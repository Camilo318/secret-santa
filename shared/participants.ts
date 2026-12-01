/** Collapses inner whitespace so "Ana  María " and "Ana María" are the same name. */
export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ")
}

export function nameKey(name: string): string {
  return cleanName(name).toLocaleLowerCase("es")
}

export function emailKey(email: string): string {
  return email.trim().toLowerCase()
}
