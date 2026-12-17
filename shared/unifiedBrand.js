// Only editable product fields may change; attachments, IDs and unrelated defaults survive.
export function applyUnifiedBrandBrief(brand, input) {
  const allowed = ['product', 'persona', 'keywords', 'differentiator', 'exclusions', 'cta']
  const patch = Object.fromEntries(allowed.filter(k => typeof input?.[k] === 'string' && input[k].length <= 5000).map(k => [k, input[k]]))
  return { ...brand, brief: { ...brand.brief, ...patch } }
}
