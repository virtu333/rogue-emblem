/** "12,400": an amount as every screen writes it, engine messages included. */
export const withCommas = (n) => Number(n || 0).toLocaleString('en-US');
