import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'

export function RouteAnnouncer() {
  const router = useRouter()
  const [title, setTitle] = useState('')
  useEffect(
    () =>
      router.subscribe('onRendered', (event) => {
        if (!event.fromLocation || !event.pathChanged) return
        requestAnimationFrame(() => setTitle(document.title))
      }),
    [router],
  )
  return (
    <div aria-live="polite" aria-atomic="true" data-route-announcer className="sr-only">
      {title}
    </div>
  )
}
