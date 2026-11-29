'use strict'
module.exports = {
  ...require('./src/zipread'),
  ...require('./src/docxGuard'),
  ...require('./src/htmlToMarkdown'),
  ...require('./src/convert'),
  ...require('./src/run')
}
