/** Returns the license file among the names in a package's folder; packages write it in either letter case. */
export function licenseFile(names: string[]): string | undefined {
  return [...names].sort().find((name) => /^licen[cs]e/i.test(name));
}
