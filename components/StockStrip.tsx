export function StockStrip({ quotes = [] }: { quotes?: { ticker: string; percentChange: number | null }[] }) {
  const moves = quotes.flatMap(({ ticker, percentChange }) => (percentChange === null ? [] : [{ ticker, percentChange }]));
  if (moves.length === 0) return null;

  return (
    <div className="measure border border-rule px-5 py-4">
      <p className="section-label">Market context</p>
      <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 font-mono text-[13.5px]">
        {moves.map(({ ticker, percentChange }) => (
          <li key={ticker} className={percentChange >= 0 ? "text-positive" : "text-negative"}>
            {ticker} {percentChange >= 0 ? "+" : ""}
            {percentChange.toFixed(1)}%
          </li>
        ))}
      </ul>
    </div>
  );
}
