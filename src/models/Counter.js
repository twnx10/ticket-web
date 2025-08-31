const { Schema, model } = require('mongoose');

const Counter = new Schema({
  guildId: { type: String, unique: true, index: true },
  next: { type: Number, default: 1 }
});

module.exports = model('Counter', Counter);