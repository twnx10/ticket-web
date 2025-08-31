const { Schema, model } = require('mongoose');

const QuickReplySchema = new Schema({
  key: { type: String },      // benzersiz kısa anahtar
  title: { type: String },    // görünen başlık
  content: { type: String }   // mesaj içeriği
}, { _id: false });

const GuildConfig = new Schema({
  guildId: { type: String, unique: true, index: true },

  logChannelId: { type: String, default: null },
  closedCategoryId: { type: String, default: null },

  cooldownMs: { type: Number, default: 5 * 60 * 1000 },
  autoCloseAfterMs: { type: Number, default: 0 }, // 0 = kapalı
  allowMultipleOpenTickets: { type: Boolean, default: false },
  dmTranscripts: { type: Boolean, default: true },
  archiveInsteadOfDelete: { type: Boolean, default: true }, // true: kanal silme, kapalı kategoriye taşı

  quickReplies: { type: [QuickReplySchema], default: [] }   // hızlı yanıtlar
}, { timestamps: true });

module.exports = model('GuildConfig', GuildConfig);