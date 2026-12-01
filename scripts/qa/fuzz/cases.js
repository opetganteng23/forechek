'use strict'
// Daftar SEMUA fungsi yang diekspor paket. Tiap fungsi harus ada di CASES (diserang dengan teks jahat 100 KB) atau di SKIP
// (dengan alasan). Fungsi baru yang belum terdaftar menggagalkan uji, sehingga tidak ada fungsi teks yang lolos diam-diam.
const P = '../../../packages/'
const load = (m) => require(P + m)

const parseOf = (s, format = 'markdown') => load('manuscript').parseManuscript(s, format)
const versionOf = (s, format = 'markdown') => ({ number: 1, format, source: s, parse: parseOf(s, format) })
const refOf = (s) => ({ citeKey: 'ab2020', title: s.slice(0, 2000), authors: [{ family: s.slice(0, 200), given: s.slice(0, 200) }], year: 2020, abstract: s, doi: '10.1234/x', url: s.slice(0, 2000), venue: s.slice(0, 500), verificationStatus: 'verified', verification: { status: 'verified' } })
const provider = (out) => ({ name: 'fake', async *stream() { yield { type: 'text_delta', text: out }; yield { type: 'message_end', usage: { inputTokens: 1, outputTokens: 1 } } } })
const buf = (s) => Buffer.from(s, 'utf8')
const criterion = { id: 'k', label: 'k', source: 'x', weight: 1, sections: ['introduction', 'abstract'] }
// Satu kasus memanggil beberapa varian: penolakan yang sah (AppError, TEXT_TOO_LONG) tidak boleh melewati varian berikutnya.
const EXPECTED_MESSAGES = /^(bukan ZIP|Environment belum lengkap|Konfigurasi tidak valid|Profil venue tidak valid|SMTP belum dikonfigurasi|nama berkas ZIP tidak aman|ZIP |entri ZIP)/i
const expected = (err) => Boolean(err) && ((typeof err.code === 'string' && err.constructor.name === 'AppError') || /TEXT_TOO_LONG/.test(err.message) || EXPECTED_MESSAGES.test(err.message))
const attempt = (...calls) => { for (const call of calls) { try { call() } catch (err) { if (!expected(err)) throw err } } }

// Fungsi yang BENAR bila menolak teks 100 KB (pemeriksa masukan atau pembaca berkas); sisanya wajib berjalan sampai selesai.
const REJECT_OK = new Set([
  'core/src/ids.js:assertObjectId', 'core/src/checkout.js:ownOrder', 'core/src/checkout.js:createCheckout', 'core/src/checkout.js:cancelCheckout', 'core/src/checkout.js:validTestPrice', 'core/src/plans.js:validatePlanSettings', 'core/src/validators.js:hashToken', 'core/src/validators.js:normalizeEmail', 'core/src/validators.js:validatePassword',
  'export/src/zip.js:readZip', 'importer/src/zipread.js:readZip', 'importer/src/docxGuard.js:guardDocx', 'literature/src/search.js:validateSearch', 'literature/src/verify.js:validateInput',
  'manuscript/src/validate.js:validateProjectInput', 'manuscript/src/validate.js:validateSaveInput', 'venues/src/schema.js:assertValidVenueProfile'
])

const CASES = {
  'ai/src/context.js': {
    buildContext: (f, s) => f({ project: { title: s, language: 'indonesia' }, venue: { name: s }, version: versionOf(s), references: [refOf(s)], history: [{ role: 'user', content: s }], userMessage: s }),
    estimateTokens: (f, s) => f(s)
  },
  'ai/src/tools.js': { hashInput: (f, s) => f({ [s.slice(0, 100)]: s }), stableStringify: (f, s) => f({ a: [s] }) },
  'ai/src/validate.js': { validateSchema: (f, s) => f({ type: 'object', properties: { a: { type: 'string', maxLength: 10 } } }, { a: s, [s.slice(0, 50)]: s }) },
  'checks/src/assess.js': {
    assessAll: (f, s) => f({ source: s, parse: parseOf(s), references: [refOf(s)], provider: provider(s), model: 'm', judge: async () => ({ verdict: 'supports', quote: s }) }),
    assessCriterion: (f, s) => f({ c: criterion, source: `## Pendahuluan\n${s}`, parse: parseOf(`## Pendahuluan\n${s}`), provider: provider(s), model: 'm' }),
    gatherSections: (f, s) => f(s, parseOf(s), ['introduction']),
    referenceQuality: (f, s) => f(criterion, [refOf(s)], new Date())
  },
  'checks/src/bibliography.js': {
    splitEntries: (f, s) => f(s),
    parseEntry: (f, s) => f(s),
    findDuplicates: (f, s) => f(load('checks/src/bibliography').splitEntries(s).slice(0, 300).map(load('checks/src/bibliography').parseEntry)),
    matchCitations: (f, s) => f(load('literature').extractCitations(s.slice(0, 40000)), load('checks/src/bibliography').splitEntries(s).slice(0, 300).map(load('checks/src/bibliography').parseEntry))
  },
  'checks/src/checks.js': { runChecks: (f, s) => f({ source: s, parse: parseOf(s), references: [refOf(s.slice(0, 5000))] }), summarizeChecks: (f, s) => f([{ status: 'fail', detail: s }]) },
  'checks/src/gap.js': { analyzeGaps: (f, s) => f({ source: s, parse: parseOf(s) }) },
  'checks/src/readiness.js': { computeReadiness: (f, s) => f({ criteria: [{ id: s, status: 'assessed', weight: 1, normalized: 0.5 }], checks: [{ checkId: s, label: s, status: 'fail', critical: true }], freshness: null }), bandOf: (f) => f(50) },
  'checks/src/report.js': { buildReport: (f, s) => f({ source: s, parse: parseOf(s), references: [refOf(s.slice(0, 5000))] }) },
  'checks/src/rubric.js': { criteriaFor: (f, s) => f({ slug: s, requiredSections: [s] }) },
  'coach/src/guard.js': { guardDraft: (f, s) => { f(s, 'bahan', []); f('Teks biasa.', s, [refOf(s.slice(0, 2000))]) }, sentences: (f, s) => f(s) },
  'coach/src/service.js': {
    insertSection: (f, s) => { f(s, 'markdown', parseOf(s), 'Pendahuluan', s.slice(0, 20000)); f(s, 'latex', parseOf(s, 'latex'), 'Abstrak', s.slice(0, 20000)) },
    systemPrompt: (f, s) => f({ heading: { indonesia: s } }, 'indonesia')
  },
  'core/src/checkout.js': {
    offersFrom: (f, s) => f({ plans: { pro: { name: s, priceMonthlyIdr: 1, priceYearlyIdr: 1 }, institutional: { name: s, priceYearlyIdr: 1 } } }, { testPrice: 5000, isSuperAdmin: true }),
    publicOrder: (f, s) => f({ gatewayOrderId: s, status: 'pending', review: s }),
    ownOrder: (f, s) => f({ findOne: async () => ({}) }, 'u', s),
    createCheckout: (f, s) => f({ user: { id: 'u', name: s }, input: { plan: s }, offers: [], Payment: {}, gateway: {} }),
    cancelCheckout: (f, s) => f({ userId: 'u', orderId: s, Payment: { findOne: async () => null }, gateway: {} }),
    validTestPrice: (f, s) => f(s)
  },
  'core/src/midtrans.js': { midtransConfig: (f, s) => f({ MIDTRANS_FAKE_URL: s, MIDTRANS_ALLOW_FAKE: 'true', MIDTRANS_SERVER_KEY: s }) },
  'core/src/paymentWebhook.js': { outcomeOf: (f, s) => f({ transaction_status: s, fraud_status: s }) },
  'core/src/ids.js': { asString: (f, s) => f(s), isObjectId: (f, s) => f(s), assertObjectId: (f, s) => f(s) },
  'core/src/logger.js': { redact: (f, s) => f({ authorization: s, nested: { [s.slice(0, 100)]: s } }) },
  'core/src/origin.js': { isSameOrigin: (f, s) => f({ origin: s, host: s, forwardedHost: s, forwardedProto: s, trustProxy: true, allowed: [s] }) },
  'core/src/plans.js': { validatePlanSettings: (f, s) => f({ trialPapers: 1, plans: { free: { name: s, note: s, features: [s] } } }), mergePlanSettings: (f, s) => f(load('core/src/plans').defaultPlanSettings({}), { plans: { free: { name: s } } }) },
  'core/src/rateLimit.js': { resolveClientIp: (f, s) => f({ forwardedFor: s, realIp: s, trustProxy: true }), effectiveMax: (f, s) => f(s, 5) },
  'core/src/registration.js': { normalizeInviteCode: (f, s) => f(s), hashInviteCode: (f, s) => f(s) },
  'core/src/validators.js': { normalizeEmail: (f, s) => f(s), validateName: (f, s) => f(s), validatePassword: (f, s) => f(s), hashToken: (f, s) => f(s) },
  'core/src/config.js': { missingVars: (f, s) => f({ ANTHROPIC_API_KEY: s }, ['ai']), assertEnv: (f, s) => f({ ANTHROPIC_API_KEY: s }, ['ai']), bootProblems: (f, s) => f({ NODE_ENV: 'production', NEXTAUTH_URL: s, AI_PROVIDER: s, TRUST_PROXY: s, REGISTRATION_MODE: s }), assertBootEnv: (f, s) => f({ NEXTAUTH_URL: s }), preflightConfigItems: (f, s) => f({ LITERATURE_PROVIDERS: s, ANTHROPIC_API_KEY: s }), loadConfig: (f, s) => f({ REQUIRE_EMAIL_VERIFICATION: s }) },
  'edits/src/diff.js': { diffLines: (f, s) => { f(s, `${s}x`); f(s.slice(0, 50000), 'a') } },
  'export/src/bibtex.js': { escapeTex: (f, s) => f(s), validateBibtex: (f, s) => f(s, [s.slice(0, 100)]), buildBibtex: (f, s) => f([refOf(s)]) },
  'export/src/docx.js': { buildDocx: (f, s) => { f({ project: { title: s.slice(0, 500) }, version: versionOf(s), references: [refOf(s.slice(0, 2000))] }); f({ project: { title: 'x' }, version: versionOf(s, 'latex') }) } },
  'export/src/latex.js': { headingParts: (f, s) => f(s), convertMarkdown: (f, s) => f(s), findPlaceholders: (f, s) => f(s), citeKeysOf: (f, s) => f(s), inspectLatex: (f, s) => f(s), validateTexStructure: (f, s) => f(s), imagesOf: (f, s) => f(s), esc: (f, s) => f(s) },
  'export/src/package.js': { buildExportPackage: (f, s) => { f({ project: { title: s.slice(0, 500) }, version: versionOf(s), references: [refOf(s.slice(0, 2000))] }); f({ project: { title: 'x' }, version: versionOf(s, 'latex'), references: [] }) } },
  'export/src/template.js': { fillTemplate: (f, s) => { f({ files: [{ name: 'main.tex', text: `\\documentclass{article}\n\\title{x}\n\\begin{document}\n${s}\n\\end{document}` }], version: versionOf(s, 'latex') }); f({ files: [{ name: 'main.tex', text: s }], version: versionOf(s) }) } },
  'export/src/zip.js': { readZip: (f, s) => f(buf(s)), createZip: (f, s) => attempt(() => f([{ name: 'a.txt', data: s }]), () => f([{ name: s.slice(0, 200), data: 'x' }])), crc32: (f, s) => f(buf(s)) },
  'figures/src/chart.js': {
    parseCsv: (f, s) => { f(s); f(`a,b\n${s}`) },
    layoutChart: (f, s) => f({ headers: [s, s], labels: [s], series: [{ name: s, values: [1] }] }),
    describeChart: (f, s) => f({ headers: [s], labels: [s], series: [{ name: s, values: [1] }] }, 'bar', s),
    niceScale: (f) => f(0, 10)
  },
  'figures/src/checks.js': { checkFigures: (f, s) => { f([{ id: '1', label: 'fig:a', name: s.slice(0, 120), caption: s, altText: s }], s) }, snippet: (f, s) => { f({ label: 'fig:a', mime: 'image/png', caption: s, altText: s }, 'latex'); f({ label: 'fig:a', mime: 'image/png', altText: s }, 'markdown') }, fileName: (f, s) => f({ label: s, mime: 'image/png' }), fileStem: (f, s) => f(s), texEscape: (f, s) => f(s) },
  'figures/src/diagram.js': { diagramProblem: (f, s) => { f(s); f(`flowchart TD\n${s.slice(0, 4900)}`) } },
  'figures/src/drawio.js': {
    drawioToMermaid: (f, s) => attempt(() => f(s), () => f(`<mxfile><diagram><mxGraphModel><root><mxCell id="1" value="${s.replace(/[<"&]/g, ' ')}" vertex="1"/></root></mxGraphModel></diagram></mxfile>`), () => f(`<mxfile>${s}</mxfile>`)),
    mermaidToDrawio: (f, s) => attempt(() => f(`flowchart TD\n${s.slice(0, 4900)}`), ...['A -- ', 'A --> ', 'A[', 'graph'].map((head) => () => f(`flowchart TD\n${head}${s.replace(/\n/g, ' ').slice(0, 4900)}`)), () => f('flowchart TD\n  A --> B'))
  },
  'figures/src/image.js': { sanitizeImage: (f, s) => attempt(() => f(Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), buf(s)])), () => f(Buffer.concat([Buffer.from('ffd8ff', 'hex'), buf(s)])), () => f(Buffer.concat([load('figures/test/fixtures').makePng(), buf(s)]))) },
  'importer/src/docxGuard.js': { guardDocx: (f, s) => f(buf(s), { filename: 'a.docx' }), neutralizeRels: (f, s) => f(s), analyzeDocument: (f, s) => f(s, s) },
  'importer/src/htmlToMarkdown.js': { parseHtml: (f, s) => f(s), toMarkdown: (f, s) => f(load('importer/src/htmlToMarkdown').parseHtml(`<p>${s}</p>`)), headingLevelOf: (f, s) => f({ type: 'para', text: s, boldOnly: true }), decode: (f, s) => f(s) },
  'importer/src/xml.js': { stripXmlComments: (f, s) => f(s) },
  'importer/src/zipread.js': { readZip: (f, s) => f(buf(s)), safeName: (f, s) => f(s), crc32: (f, s) => f(buf(s)) },
  'indicators/src/report.js': { buildIndicators: (f, s) => f({ source: s, parse: parseOf(s), references: [refOf(s)] }) },
  'indicators/src/similarity.js': { similarityIndicator: (f, s) => f({ text: s, corpus: [{ id: 'a', label: 'a', title: 't', text: s.slice(0, 5000) }] }) },
  'indicators/src/style.js': { styleIndicator: (f, s) => f({ text: s }) },
  'literature/src/citations.js': {
    normalizeText: (f, s) => f(s),
    extractCitations: (f, s) => attempt(() => f(s), () => f(s.slice(0, 40000))),
    validateCitations: (f, s) => attempt(() => f(s, [refOf('judul')]), () => f(s.slice(0, 40000), [refOf('judul')])),
    sanitizeCitations: (f, s) => attempt(() => f(s, [refOf('judul')]), () => f(s.slice(0, 40000), [refOf(s.slice(0, 2000))])),
    safePrefixLength: (f, s) => f(s),
    evaluateCitation: (f, s) => f({ kind: 'identifier', ident: s, raw: s }, [refOf(s)]),
    createStreamSanitizer: (f, s) => { const z = f([refOf('judul')]); attempt(() => { for (let i = 0; i < s.length; i += 2000) z.push(s.slice(i, i + 2000)) }) }
  },
  'literature/src/claims.js': { checkClaimSupport: (f, s) => f({ claim: s, reference: refOf(s), judge: async () => ({ verdict: 'supports', quote: s }) }), createLlmJudge: (f, s) => f({ provider: provider(s), model: 'm' })({ claim: s, abstract: s }) },
  'literature/src/compare.js': { titleSimilarity: (f, s) => f(s.slice(0, 20000), `${s.slice(0, 20000)}x`), compareAuthors: (f, s) => f([{ family: s }], [{ family: s }]), compareYear: (f, s) => f(s, 2020) },
  'literature/src/normalize.js': {
    normalizeDoi: (f, s) => { f(s); f(`10.1234/${s}`); f(`https://doi.org/${s}`) },
    normalizeTitle: (f, s) => f(s),
    normalizeFamily: (f, s) => f(s),
    cleanText: (f, s) => f(s),
    splitName: (f, s) => f(s),
    yearOf: (f, s) => f(s),
    abstractFromInverted: (f, s) => f({ [s]: [0], a: [1] }),
    fromOpenAlex: (f, s) => f({ id: s, doi: s, title: s, authorships: [{ author: { display_name: s } }], primary_location: { source: { display_name: s }, landing_page_url: s }, publication_year: 2020 }, new Date()),
    fromCrossref: (f, s) => f({ DOI: s, title: [s], author: [{ family: s, given: s }], abstract: s, URL: s, 'container-title': [s] }, new Date()),
    fromSemanticScholar: (f, s) => f({ paperId: s, title: s, authors: [{ name: s }], abstract: s, url: s, externalIds: { DOI: s } }, new Date())
  },
  'literature/src/search.js': { validateSearch: (f, s) => f({ query: s, language: s }), dedupKey: (f, s) => f({ title: s, authors: [{ family: s }] }), dedupe: (f, s) => f([{ title: s, authors: [{ family: s }], provider: 'a', sources: [] }, { title: s, authors: [], provider: 'b', sources: [] }]), searchLiterature: (f, s) => f({ providers: [{ name: 'a', search: async () => [] }], params: { query: s.slice(0, 300) || 'abc' } }) },
  'literature/src/verify.js': { validateInput: (f, s) => { f({ doi: s }); f({ title: s, authors: [s], url: s }) }, verifyReference: (f, s) => f({ input: { title: s.slice(0, 500) || 'judul' }, resolvers: [], searchers: [] }) },
  'literature/src/library.js': { uniqueCiteKey: (f, s) => f({ authors: [{ family: s }], title: s, year: 2020 }, new Set()), baseKey: (f, s) => f({ authors: [{ family: s }], title: s, year: 2020 }) },
  'mailer/index.js': { smtpConfig: (f, s) => attempt(() => f({ SMTP_HOST: s, SMTP_PORT: s, SMTP_USER: s }), () => f({ SMTP_HOST: s, SMTP_PORT: '587', SMTP_USER: s, SMTP_PASS: s, MAIL_FROM: s })) },
  'manuscript/src/parser.js': {
    headingLine: (f, s) => f(s), parseManuscript: (f, s) => { f(s, 'markdown'); f(s, 'latex'); f(s) }, normalizeSource: (f, s) => f(s), detectFormat: (f, s) => f(s), classifyHeading: (f, s) => f(s), sectionText: (f, s) => f(s, { start: 0, end: s.length }), countWords: (f, s) => f(s)
  },
  'manuscript/src/progress.js': { buildBoard: (f, s) => f({ items: [{ group: 'bagian', id: s, title: s, status: 'fail' }] }, { [s]: 'selesai' }), computeNextStep: (f, s) => f({ hasManuscript: true, hasTarget: true, board: [{ id: s, title: s, status: 'belum' }] }) },
  'manuscript/src/service.js': { checksumOf: (f, s) => f(s) },
  'manuscript/src/validate.js': { validateSource: (f, s) => f(s), validateProjectInput: (f, s) => f({ title: s, venueSlug: s, language: s }), validateSaveInput: (f, s) => f({ source: s, format: s, baseRevision: 1 }) },
  'targets/src/ai.js': {
    parseOutput: (f, s) => f(s), systemPrompt: (f) => f(), wrapGuideline: (f, s) => f(s), estimateTokens: (f, s) => f(s),
    groundRules: (f, s) => f(Array.from({ length: 200 }, (_, i) => ({ type: i % 2 ? 'required_section' : 'abstract_words', value: i % 2 ? { name: s.slice(0, 60) } : { max: 250 }, quote: s.slice(0, 300) })), s),
    extractWithAi: (f, s) => f({ provider: provider(s), model: 'm', text: s })
  },
  'targets/src/latex.js': { extractLatex: (f, s) => f([{ name: 'a.tex', text: s }]), stripComments: (f, s) => f(s) },
  'targets/src/rules.js': { validateValue: (f, s) => { for (const t of ['required_section', 'section_order', 'abstract_words', 'citation_style', 'keywords']) f(t, { name: s, names: [s], max: s, style: s }) }, describeRule: (f, s) => f({ type: 'required_section', value: { name: s } }), sameRule: (f, s) => f({ type: s, value: s }, { type: s, value: s }), toProfile: (f, s) => f([{ type: 'required_section', value: { name: s }, status: 'confirmed' }], 1), sectionKey: (f, s) => f(s) },
  'targets/src/template.js': { readTemplate: (f, s) => f(buf(s), { filename: 'a.tex' }), parseTemplateSync: (f, s) => attempt(() => f(buf(s), { filename: 'a.tex' }), () => f(buf(s), { filename: 'a.zip' })) },
  'venues/src/schema.js': { validateVenueProfile: (f, s) => f({ slug: s, name: s, requiredSections: [s], sources: [{ url: s }] }), assertValidVenueProfile: (f, s) => f({ slug: s, name: s }) }
}

const NOT_TEXT = 'tidak menerima teks pengguna'
const SERVICE = 'pabrik layanan; teks pengguna diteruskan ke fungsi murni yang diuji di sini, dan regex di dalamnya diperiksa audit regex'
const SKIP = {
  'ai/src/agent.js': { runAgent: SERVICE, ProviderError: NOT_TEXT, zeroUsage: NOT_TEXT, addUsage: NOT_TEXT },
  'ai/src/chat.js': { createChatService: SERVICE },
  'ai/src/config.js': { loadAiConfig: 'membaca konfigurasi server', modelFor: NOT_TEXT },
  'ai/src/tools.js': { createToolRegistry: NOT_TEXT, ToolError: NOT_TEXT },
  'ai/src/usage.js': { billedFor: NOT_TEXT, tokensOf: NOT_TEXT, recordUsage: NOT_TEXT },
  'ai/src/providers/anthropic.js': { createAnthropicProvider: 'klien jaringan', mapError: NOT_TEXT },
  'ai/src/providers/demo.js': { createDemoProvider: 'penyedia tiruan untuk uji' },
  'ai/src/providers/fake.js': { createFakeProvider: 'penyedia tiruan untuk uji' },
  'ai/src/providers/index.js': { createProviderFromEnv: 'membaca konfigurasi server' },
  'checks/src/service.js': { createReportService: SERVICE },
  'coach/src/service.js': { createCoachService: SERVICE },
  'core/src/errors.js': { AppError: NOT_TEXT, isAppError: NOT_TEXT },
  'core/src/ids.js': { ownedFilter: NOT_TEXT },
  'core/src/logger.js': { createLogger: NOT_TEXT },
  'core/src/oauth.js': { googleLinkUpdate: NOT_TEXT },
  'core/src/checkout.js': { newOrderId: NOT_TEXT },
  'core/src/midtrans.js': { createGateway: 'klien jaringan' },
  'core/src/payments.js': { verifyMidtransSignature: 'membandingkan tanda tangan; tanpa pengolahan teks' },
  'core/src/paymentWebhook.js': { processMidtransNotification: SERVICE },
  'core/src/plans.js': { defaultPlanSettings: 'membaca konfigurasi server', quotaFromSettings: NOT_TEXT, isAdminRole: NOT_TEXT, isSuperAdminRole: NOT_TEXT },
  'core/src/rateLimit.js': { createRateLimiter: NOT_TEXT, createRedisRateLimiter: NOT_TEXT, createResilientLimiter: NOT_TEXT },
  'core/src/reauth.js': { isFreshGoogleAuth: NOT_TEXT },
  'core/src/registration.js': { registrationMode: 'membaca konfigurasi server', newInviteCode: NOT_TEXT },
  'core/src/response.js': { newRequestId: NOT_TEXT, okBody: NOT_TEXT, errorBody: NOT_TEXT },
  'core/src/usage.js': { periodStartOf: NOT_TEXT, resolveUsage: NOT_TEXT, effectivePlan: NOT_TEXT, checkQuota: NOT_TEXT },
  'core/src/validators.js': { generateToken: NOT_TEXT },
  'edits/src/service.js': { createEditService: SERVICE },
  'edits/src/tools.js': { createEditTools: SERVICE },
  'export/src/overleaf.js': { createFakeOverleafProvider: NOT_TEXT, getOverleafProvider: NOT_TEXT },
  'figures/src/run.js': { processImage: 'menjalankan sanitizeImage di worker berbatas waktu', parseDrawio: 'menjalankan drawioToMermaid di worker berbatas waktu' },
  'figures/src/service.js': { createFigureService: SERVICE },
  'importer/src/convert.js': { convertDocx: 'menerima berkas DOCX; selalu di worker berbatas waktu; bagian teksnya diuji lewat docxGuard dan htmlToMarkdown', notCarried: NOT_TEXT },
  'importer/src/run.js': { importDocx: 'menjalankan convertDocx di worker berbatas waktu' },
  'literature/src/library.js': { createReferenceService: SERVICE },
  'literature/src/tools.js': { createLiteratureTools: SERVICE },
  'literature/src/providers/adapters.js': { openalex: 'klien jaringan', crossref: 'klien jaringan', semanticscholar: 'klien jaringan' },
  'literature/src/providers/fixture.js': { createFixtureProvider: 'penyedia tiruan untuk uji' },
  'literature/src/providers/http.js': { createHttp: 'klien jaringan', LiteratureProviderError: NOT_TEXT },
  'literature/src/providers/index.js': { createLiteratureProvidersFromEnv: 'membaca konfigurasi server' },
  'mailer/index.js': { sendVerificationEmail: 'mengirim email', sendPasswordResetEmail: 'mengirim email', sendAnalysisCompleteEmail: 'mengirim email', sendPaymentConfirmationEmail: 'mengirim email' },
  'manuscript/src/retention.js': { createRetentionService: SERVICE },
  'manuscript/src/service.js': { createProjectService: SERVICE },
  'manuscript/src/trial.js': { createTrialGate: SERVICE },
  'targets/src/run.js': { parseTemplate: 'menjalankan parseTemplateSync di worker berbatas waktu' },
  'targets/src/rules.js': { customFreshness: NOT_TEXT },
  'targets/src/service.js': { createTargetService: SERVICE }
}

module.exports = { CASES, SKIP, REJECT_OK, expected, load }
