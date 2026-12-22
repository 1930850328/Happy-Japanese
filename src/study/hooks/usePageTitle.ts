import { useEffect } from 'react'

export function usePageTitle(title: string) {
  useEffect(() => {
    const previous = document.title
    document.title = `${title} · 日语只读课`
    return () => {
      document.title = previous
    }
  }, [title])
}
