import { useEffect, useState } from 'react'

// The brand's formats, for the screens that let someone pick one.
export function useFormats(brandId, request) {
  const [formats, setFormats] = useState([])
  useEffect(() => {
    const controller = new AbortController()
    request(`formats?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal).then(result => { if (!controller.signal.aborted) setFormats(result.formats) }).catch(() => {})
    return () => controller.abort()
  }, [brandId, request])
  return formats
}
