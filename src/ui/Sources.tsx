export function Sources({ items }: { items: { title: string; url: string }[] }) {
  if (items.length === 0) return null
  return (
    <div className="sources">
      <h4>출처</h4>
      <ul>
        {items.map((s) => (
          <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}<span className="sr-only"> (새 창)</span></a></li>
        ))}
      </ul>
    </div>
  )
}
