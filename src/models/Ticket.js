const { Schema, model } = require('mongoose');

const Ticket = new Schema({
  guildId: { type: String, index: true },
  channelId: { type: String, unique: true, sparse: true },
  ownerId: { type: String, index: true },
  number: { type: Number, index: true },
  departmentKey: { type: String, index: true },

  status: { type: String, enum: ['open', 'locked', 'closed'], default: 'open' },
  priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },

  tags: { type: [String], default: [] },
  extraData: { type: Object, default: {} },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  lastActivityAt: { type: Date, default: Date.now },
  closedAt: { type: Date, default: null },
  reopenedCount: { type: Number, default: 0 }
});

module.exports = model('Ticket', Ticket);