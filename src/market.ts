export async function gateMarketSnapshot(pair: string) {
  const root = "https://api.gateio.ws/api/v4/spot";
  const encodedPair = encodeURIComponent(pair);
  const [tickerResponse, candleResponse, bookResponse] = await Promise.all([
    fetch(`${root}/tickers?currency_pair=${encodedPair}`, { signal: AbortSignal.timeout(10_000) }),
    fetch(`${root}/candlesticks?currency_pair=${encodedPair}&interval=5m&limit=24`, { signal: AbortSignal.timeout(10_000) }),
    fetch(`${root}/order_book?currency_pair=${encodedPair}&limit=10`, { signal: AbortSignal.timeout(10_000) }),
  ]);

  if (!tickerResponse.ok || !candleResponse.ok || !bookResponse.ok) {
    throw new Error("Gate.io public market data request failed");
  }

  const [tickers, candles, orderBook] = await Promise.all([
    tickerResponse.json(),
    candleResponse.json(),
    bookResponse.json(),
  ]);

  if (
    !Array.isArray(tickers) || !tickers[0] || !Array.isArray(candles) || candles.length < 2 ||
    !orderBook || !Array.isArray(orderBook.bids) || !Array.isArray(orderBook.asks)
  ) {
    throw new Error("Gate.io returned incomplete market data");
  }

  return {
    exchange: "Gate.io",
    pair,
    fetchedAt: new Date().toISOString(),
    ticker: tickers[0],
    candles,
    orderBook,
  };
}
