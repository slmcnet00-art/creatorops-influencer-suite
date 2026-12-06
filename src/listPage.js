export function listPage(items, requested, size) {
  const pages = Math.max(1, Math.ceil(items.length / size))
  const page = Math.max(1, Math.min(requested, pages))
  return { page, pages, items: items.slice((page - 1) * size, page * size), total: items.length, size }
}
