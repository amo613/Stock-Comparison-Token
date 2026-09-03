// Devnet-Verbindung fürs Web (Server-Routen): Salden, Transaktionen bauen,
// signierte Transaktionen senden. Bestätigung per Polling (shared/solana/confirm).
import { Connection } from '@solana/web3.js';
import { solanaDevnetRpcUrl } from '@ssc/shared/env';

export { confirmByPolling } from '@ssc/shared/solana/confirm';

let _conn: Connection | undefined;
export const getDevnetConnection = () =>
  (_conn ??= new Connection(solanaDevnetRpcUrl(), { commitment: 'confirmed' }));
