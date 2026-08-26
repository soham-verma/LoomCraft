/** User-facing names for connector instances in an assembly. */

export function displayConnectorName(type, instanceName, index) {
  const custom = typeof instanceName === 'string' ? instanceName.trim() : ''
  if (custom) return custom
  if (type?.name) return type.name
  return `Connector ${index + 1}`
}

/** Compact ref used in links and banners: custom name if set, otherwise C1/C2. */
export function shortConnectorRef(type, instanceName, index) {
  const custom = typeof instanceName === 'string' ? instanceName.trim() : ''
  if (custom) return custom
  return `C${index + 1}`
}
