/**
 * Backward links only, never part of the primary navigation.
 * For /excerpt and /export, an explicit redirect fragment would discard a
 * saved selection. Leave it out: the browser carries #cut-61 (or its older
 * #tour-451-cut-61 form), while the fixed step selects the right control.
 * Other items open an actual matching step or a native help disclosure.
 */
export const legacyRoutes = Object.freeze({
  '/start': '/demo',
  '/stitch': '/demo#stitch',
  '/redact': '/demo#redact',
  '/excerpt': '/demo?step=excerpt',
  '/export': '/demo?step=export',
  '/tickets': '/help#export',
  '/projects': '/help#projects',
  '/access': '/help#login'
})
