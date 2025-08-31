const { Schema, model } = require('mongoose');

const CustomFieldSchema = new Schema({
  key: { type: String }, // 'siparis_id' gibi
  label: { type: String },
  style: { type: String, enum: ['short', 'paragraph'], default: 'short' },
  required: { type: Boolean, default: false },
  maxLength: { type: Number, default: 100 }
}, { _id: false });

const Department = new Schema({
  guildId: { type: String, index: true },
  key: { type: String }, // benzersiz kısa anahtar (destek, satis, vb.)
  name: { type: String },
  description: { type: String, default: '' },
  emoji: { type: String, default: '📝' },
  supportRoleId: { type: String, required: true },
  categoryId: { type: String, required: true },
  customFields: { type: [CustomFieldSchema], default: [] } // max 4 alan önerilir
}, { timestamps: true });

Department.index({ guildId: 1, key: 1 }, { unique: true });

module.exports = model('Department', Department);