/**
 * CSV provider: bars you uploaded yourself (any market, any vendor).
 * Nothing is fetched; uploaded bars are stored in the same disk cache and served from there.
 */
export default {
  id: 'csv',
  name: 'My uploaded CSV data',
  assetClasses: ['future', 'stock', 'forex', 'crypto'],
  needsKey: false,
  configured: () => true,
};
