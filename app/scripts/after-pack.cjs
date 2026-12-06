const { join } = require('node:path')

module.exports = async context => {
  if (context.electronPlatformName !== 'darwin') throw new Error('Sufflor packaging is macOS-only.')
  require('./mac-uuid.cjs').rewriteApp(join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`))
}
