import { logToMain } from "@/web/background/log-to-main";
import { AppConfig, type Config } from "@/web/Config";

/** The referral code of Kalandra's author in Path of Exile 2, and its page on the official site. */
export const REFERRAL_CODE = "6bPXAekD";
export const REFERRAL_URL = `https://pathofexile2.com/referral/${REFERRAL_CODE}`;

/** Hides the box with the code for good, also when the Settings window with this copy of the config closes without Save. */
export function hideReferral(copy: Pick<Config, "showReferral">): void {
  copy.showReferral = false;
  AppConfig().showReferral = false;
}

/** Copies the code, and returns whether that worked. A browser on another computer has no clipboard for this page. */
export async function copyReferralCode(): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(REFERRAL_CODE);
    return true;
  } catch (error) {
    logToMain("warn", `Cannot copy the referral code: ${String(error)}`);
    return false;
  }
}
