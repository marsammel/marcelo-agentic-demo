interface Props {
  legacyUrl: string
  modernUrl: string | undefined
}

/** Two frames of the single map, one per app. Each frame has its own heading and address; nothing is shared. */
export function SideBySide({ legacyUrl, modernUrl }: Props) {
  const modernMissing = !modernUrl || modernUrl === legacyUrl

  return (
    <div className="compare">
      <section className="compare-frame">
        <h2>Legacy</h2>
        <p className="compare-address">{legacyUrl}</p>
        <iframe title="Legacy" src="/?app=legacy" />
      </section>
      {modernMissing ? (
        <section className="compare-frame">
          <h2>Modern</h2>
          <p role="alert" className="error">
            The modern address is missing or the same as the legacy one. Set VITE_MODERN_API_URL to the modern
            app's address and build again.
          </p>
        </section>
      ) : (
        <section className="compare-frame">
          <h2>Modern</h2>
          <p className="compare-address">{modernUrl}</p>
          <iframe title="Modern" src="/?app=modern" />
        </section>
      )}
    </div>
  )
}
