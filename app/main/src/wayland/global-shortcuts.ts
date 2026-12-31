import type { UnregisteredHotkey } from "../../../ipc/hotkeys";
import type { ShortcutAction } from "../../../ipc/types";
import type { Logger } from "../RemoteLogger";
import type { ShortcutRegistrar } from "../shortcuts/input-backend";
import type { DbusClient } from "./dbus-client";
import { dbusString } from "./dbus-wire";
import { shortcutPortalId } from "./evdev-keys";
import * as gs from "./global-shortcuts-helpers";
import { closePortalSession, waylandDebug } from "./portal-request";

export { shortcutPortalId };

type TriggerFn = (entry: ShortcutAction) => void;

/**
 * Registers Kalandra hotkeys through `org.freedesktop.portal.GlobalShortcuts`. Opens a portal session when the game
 * window becomes active and closes it on blur. Only already-approved shortcuts are bound on focus so no desktop
 * dialog pops up unprompted; new approvals and desktop edits run from `configure()`.
 */
export class GlobalShortcutsPortal implements ShortcutRegistrar {
  readonly releasePressedKeys = false;
  private sessionHandle: string | null = null;
  private generation = 0;
  private tokenSeq = 1;
  private matchReady = false;
  private binding = false;
  private pendingUnregister = false;
  private pendingRegister: [ShortcutAction[], TriggerFn] | null = null;
  private lastUnapprovedLog = "";
  private activeEntries = new Map<string, ShortcutAction>();
  private knownActions: ShortcutAction[] = [];
  private onTrigger: TriggerFn | null = null;
  private onFailed: ((failed: UnregisteredHotkey[]) => void) | null = null;
  private readonly unsubActivated: () => void;
  private readonly unsubChanged: () => void;

  constructor(
    private readonly dbus: DbusClient,
    private readonly logger: Pick<Logger, "write">,
    private readonly onPrompt: (active: boolean) => void = () => {},
    private readonly onBindings: (b: Record<string, string>) => void = () => {},
    private readonly onConfigureUnsupported?: () => void,
  ) {
    this.unsubActivated = dbus.onSignal(gs.GS_IFACE, "Activated", (msg) => {
      if (dbusString(msg.body[0]) !== this.sessionHandle) return;
      const id = dbusString(msg.body[1]);
      const entry = this.activeEntries.get(id);
      waylandDebug(
        this.logger,
        `GlobalShortcuts Activated id=${id} matched=${String(Boolean(entry))}`,
      );
      if (entry && this.onTrigger) this.onTrigger(entry);
    });
    this.unsubChanged = dbus.onSignal(
      gs.GS_IFACE,
      "ShortcutsChanged",
      (msg) => {
        if (dbusString(msg.body[0]) !== this.sessionHandle) return;
        const t = gs.parseShortcutEntries(msg.body[1]);
        this.reportTriggers(this.knownActions, t, true);
      },
    );
  }

  setFailureListener(listener: (failed: UnregisteredHotkey[]) => void): void {
    this.onFailed = listener;
  }

  async register(
    actions: ShortcutAction[],
    onTrigger: TriggerFn,
  ): Promise<UnregisteredHotkey[] | undefined> {
    if (this.binding) {
      this.pendingUnregister = false;
      this.pendingRegister = [actions, onTrigger];
      return undefined;
    }
    const supported = gs.portalActions(actions);
    this.knownActions = supported;
    const gen = ++this.generation;
    this.pendingUnregister = false;
    await this.closeCurrentSession();
    if (gen !== this.generation) return undefined;
    if (supported.length === 0) return [];
    waylandDebug(this.logger, `GlobalShortcuts register (${supported.length})`);

    await this.ensureMatches();
    if (gen !== this.generation) return undefined;

    const handle = await this.newSession();
    if (gen !== this.generation) {
      await closePortalSession(this.dbus, handle);
      return undefined;
    }

    this.sessionHandle = handle;
    this.activeEntries = gs.indexPortalActions(supported);
    this.onTrigger = onTrigger;

    const existing = await this.listTriggers(handle);
    if (gen !== this.generation) {
      await this.closeCurrentSession();
      return undefined;
    }
    if (existing === null) {
      this.logger.write(
        "warn [Wayland] GlobalShortcuts ListShortcuts failed; skipping automatic bind",
      );
      await this.closeCurrentSession();
      return gs.unapprovedHotkeys(supported);
    }

    this.onBindings(gs.mapPortalBindings(supported, existing));
    const split = gs.splitApprovedShortcuts(supported, existing);
    if (split.approved.length === 0) {
      this.logUnapproved(split.unapproved);
      await this.closeCurrentSession();
      return gs.unapprovedHotkeys(split.unapproved);
    }

    const bound = await this.bindShortcuts(handle, split.approved);
    const superseded = this.pendingUnregister || this.pendingRegister;
    if (superseded || gen !== this.generation) {
      await this.closeCurrentSession();
      this.flushPending();
      return undefined;
    }
    if (bound.code !== 0) {
      this.logger.write(
        `warn [Wayland] GlobalShortcuts BindShortcuts returned ${bound.code}`,
      );
      return gs.unapprovedHotkeys(supported);
    }

    const merged = gs.mergePortalTriggers(existing, bound.results);
    this.onBindings(gs.mapPortalBindings(supported, merged));
    const unbound = [
      ...split.unapproved,
      ...gs.unboundAfterBind(split.approved, bound.results),
    ];
    this.logUnapproved(unbound);
    return gs.unapprovedHotkeys(unbound);
  }

  /** Reads KDE's current triggers silently so Settings displays active bindings even before game focus. */
  readonly syncBindings = async (actions?: ShortcutAction[]): Promise<void> => {
    const supported = actions ? gs.portalActions(actions) : this.knownActions;
    if (actions) this.knownActions = supported;
    if (this.binding || supported.length === 0) return;
    try {
      await this.withTemporaryOrActiveSession(async (handle) => {
        const existing = await this.listTriggers(handle);
        if (existing) this.reportTriggers(supported, existing, false);
      });
    } catch {
      // Best-effort sync; register() logs portal failures on game focus
    }
  };

  /** Prompts for new shortcuts via `BindShortcuts` or opens desktop shortcut settings via `ConfigureShortcuts`. */
  async configure(
    actions: ShortcutAction[],
  ): Promise<UnregisteredHotkey[] | void> {
    if (this.binding) return;
    const supported = gs.portalActions(actions);
    this.knownActions = supported;
    try {
      return await this.withTemporaryOrActiveSession(
        async (handle, own) =>
          await gs.runConfigurePortal(supported, {
            list: async () => await this.listTriggers(handle),
            bind: async (list) => await this.bindShortcuts(handle, list),
            openConfig: async () =>
              await gs.openPortalConfigureShortcuts(
                this.dbus,
                handle,
                this.onPrompt,
                this.logger,
                this.onConfigureUnsupported,
              ),
            onBindings: this.onBindings,
            onBound: () => {
              if (!own) this.activeEntries = gs.indexPortalActions(supported);
              this.lastUnapprovedLog = "";
            },
          }),
      );
    } finally {
      this.flushPending();
    }
  }

  private async ensureMatches(): Promise<void> {
    if (this.matchReady) return;
    await gs.addGlobalShortcutsMatches(this.dbus);
    this.matchReady = true;
  }

  private async newSession(): Promise<string> {
    return await gs.createGlobalShortcutsSession(this.dbus, this.tokenSeq++);
  }

  private async listTriggers(handle: string) {
    return await gs.listPortalTriggers(this.dbus, handle, this.tokenSeq++);
  }

  private reportTriggers(
    actions: ShortcutAction[],
    triggers: Map<string, string>,
    log: boolean,
  ): void {
    this.onBindings(gs.mapPortalBindings(actions, triggers));
    const { unapproved } = gs.splitApprovedShortcuts(actions, triggers);
    if (log) this.logUnapproved(unapproved);
    this.onFailed?.(gs.unapprovedHotkeys(unapproved));
  }

  private async withTemporaryOrActiveSession<T>(
    fn: (handle: string, ownSession: boolean) => Promise<T>,
  ): Promise<T> {
    await this.ensureMatches();
    const ownSession = this.sessionHandle === null;
    const handle = this.sessionHandle ?? (await this.newSession());
    try {
      return await fn(handle, ownSession);
    } finally {
      if (ownSession) await closePortalSession(this.dbus, handle);
    }
  }

  private logUnapproved(actions: ShortcutAction[]): void {
    this.lastUnapprovedLog = gs.logUnapprovedShortcuts(
      actions,
      this.lastUnapprovedLog,
      this.logger,
    );
  }

  private async bindShortcuts(handle: string, actions: ShortcutAction[]) {
    this.binding = true;
    try {
      return await gs.bindPortalShortcuts(
        this.dbus,
        handle,
        actions,
        `kalandra_gs_b_${this.tokenSeq++}`,
        this.onPrompt,
      );
    } finally {
      this.binding = false;
    }
  }

  private flushPending(): void {
    if (this.pendingUnregister) {
      this.pendingUnregister = false;
      this.unregisterAll();
      return;
    }
    const pending = this.pendingRegister;
    if (!pending) return;
    this.pendingRegister = null;
    void this.register(...pending).then(
      (failed) => {
        if (failed) this.onFailed?.(failed);
      },
      (error: unknown) => {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.write(`error [Wayland] Register failed: ${msg}`);
      },
    );
  }

  unregisterAll(): void {
    if (this.binding) {
      this.pendingRegister = null;
      this.pendingUnregister = true;
      return;
    }
    this.generation++;
    this.activeEntries.clear();
    this.onTrigger = null;
    void this.closeCurrentSession();
  }

  dispose(): void {
    this.binding = false;
    this.pendingUnregister = false;
    this.pendingRegister = null;
    this.unregisterAll();
    this.unsubActivated();
    this.unsubChanged();
  }

  private async closeCurrentSession(): Promise<void> {
    const handle = this.sessionHandle;
    this.sessionHandle = null;
    if (handle) await closePortalSession(this.dbus, handle);
  }
}
