const mongoose = require('mongoose')
const dbConnect = require('./connection')

const User = require('./models/User')
const Setting = require('./models/Setting')
const ImportSession = require('./models/ImportSession')
const GapReport = require('./models/GapReport')
const TargetSource = require('./models/TargetSource')
const TargetRuleSet = require('./models/TargetRuleSet')
const CoachDraft = require('./models/CoachDraft')
const Figure = require('./models/Figure')
const InviteCode = require('./models/InviteCode')
const Project = require('./models/Project')
const ManuscriptVersion = require('./models/ManuscriptVersion')
const Message = require('./models/Message')
const UsageLedger = require('./models/UsageLedger')
const AiUsageLog = require('./models/AiUsageLog')
const Reference = require('./models/Reference')
const ReferenceCandidate = require('./models/ReferenceCandidate')
const VenueProfile = require('./models/VenueProfile')
const ReadinessReport = require('./models/ReadinessReport')
const EditProposal = require('./models/EditProposal')
// Model lama (alur analisis sebelum Tahap 2); akan dipensiunkan bertahap.
const Manuscript = require('./models/Manuscript')
const Analysis = require('./models/Analysis')
const Journal = require('./models/Journal')
const Payment = require('./models/Payment')
const KumCalculation = require('./models/KumCalculation')

const cascade = require('./cascade')
const newObjectId = () => new mongoose.Types.ObjectId()

module.exports = {
  dbConnect,
  newObjectId,
  ...cascade,
  User,
  Setting,
  ImportSession,
  GapReport,
  TargetSource,
  TargetRuleSet,
  CoachDraft,
  Figure,
  InviteCode,
  Project,
  ManuscriptVersion,
  Message,
  UsageLedger,
  AiUsageLog,
  Reference,
  ReferenceCandidate,
  VenueProfile,
  ReadinessReport,
  EditProposal,
  Manuscript,
  Analysis,
  Journal,
  Payment,
  KumCalculation
}
