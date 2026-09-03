// Cluster-Schalter fürs UI (PERP-CONCEPT A.6): Devnet-Banner, Solscan-Links.
// process.env.NEXT_PUBLIC_CLUSTER muss wörtlich stehen (Next backt es ins Bundle).
export const CLUSTER = process.env.NEXT_PUBLIC_CLUSTER || 'devnet';
export const isDevnet = CLUSTER !== 'mainnet-beta';
export const solscanTx = (signature: string) =>
  `https://solscan.io/tx/${signature}${isDevnet ? '?cluster=devnet' : ''}`;
