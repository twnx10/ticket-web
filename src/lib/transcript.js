const transcripts = require('discord-html-transcripts');

async function generateTranscript(channel, fileName = null, limit = 1500) {
  const safeName = fileName || `${channel?.name || 'ticket'}.html`;
  const buffer = await transcripts.createTranscript(channel, {
    limit,                  // -1 = tüm mesajlar; daha küçük tutmak daha güvenli
    returnBuffer: true,
    fileName: safeName,
    saveImages: false,      // boyutu küçük tutmak için kapalı
    poweredBy: false
  });
  return { buffer, name: safeName };
}

module.exports = { generateTranscript };