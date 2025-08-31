const express = require('express');
const path = require('path');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const passport = require('passport');
const DiscordStrategy = require('passport-discord').Strategy;
const ms = require('ms');

const GuildConfig = require('../models/GuildConfig');
const Department = require('../models/Department');
const Ticket = require('../models/Ticket');

const {
  closeTicket, lockTicket, unlockTicket, reopenTicket,
  getGuildConfig
} = require('../lib/tickets');

module.exports = function attachWeb(client) {
  const app = express();
  const port = process.env.WEB_PORT || 3000;

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  app.use(session({
    secret: process.env.WEB_SESSION_SECRET || 'change-me',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: process.env.MONGO_URI,
      collectionName: 'sessions'
    }),
    cookie: { maxAge: 14 * 24 * 60 * 60 * 1000 }
  }));

  passport.serializeUser((user, done) => done(null, user));
  passport.deserializeUser((obj, done) => done(null, obj));
  passport.use(new DiscordStrategy({
    clientID: process.env.CLIENT_ID,
    clientSecret: process.env.CLIENT_SECRET,
    callbackURL: process.env.OAUTH_CALLBACK_URL,
    scope: ['identify', 'guilds']
  }, (accessToken, refreshToken, profile, done) => {
    return done(null, profile);
  }));

  app.use(passport.initialize());
  app.use(passport.session());

  function ensureAuth(req, res, next) {
    if (req.isAuthenticated()) return next();
    return res.redirect('/login');
  }
  function hasManageGuild(g) {
    try {
      const perms = BigInt(g.permissions || '0');
      return (perms & 0x20n) !== 0n || (perms & 0x8n) !== 0n;
    } catch {
      return false;
    }
  }
  function canManageGuild(req, guildId) {
    const g = (req.user?.guilds || []).find(x => x.id === guildId);
    return g ? hasManageGuild(g) : false;
  }
  function ensureGuild(req, res, next) {
    const guildId = req.params.guildId;
    if (!canManageGuild(req, guildId)) return res.status(403).send('Bu sunucuyu yönetme yetkiniz yok.');
    if (!client.guilds.cache.has(guildId)) {
      const invite = `https://discord.com/api/oauth2/authorize?client_id=${process.env.CLIENT_ID}&scope=bot%20applications.commands&permissions=8`;
      return res.status(400).send(`Bot bu sunucuda değil. Davet: ${invite}`);
    }
    next();
  }

  app.get('/', (req, res) => {
    const auth = req.isAuthenticated();
    let manageable = [];
    let notInBot = [];
    if (auth) {
      const guilds = req.user.guilds || [];
      manageable = guilds.filter(hasManageGuild).map(g => ({
        id: g.id, name: g.name, icon: g.icon, inBot: client.guilds.cache.has(g.id)
      }));
      notInBot = manageable.filter(g => !g.inBot);
    }
    res.render('home', {
      auth, user: req.user, manageable, notInBot,
      inviteBase: `https://discord.com/api/oauth2/authorize?client_id=${process.env.CLIENT_ID}&scope=bot%20applications.commands&permissions=8`
    });
  });

  app.get('/login', passport.authenticate('discord'));
  app.get('/auth/callback',
    passport.authenticate('discord', { failureRedirect: '/login' }),
    (req, res) => res.redirect('/')
  );
  app.get('/logout', (req, res) => {
    req.logout(() => res.redirect('/'));
  });

  // Dashboard
  app.get('/dashboard/:guildId', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const guild = client.guilds.cache.get(guildId);

    const cfg = await getGuildConfig(guildId);
    const deps = await Department.find({ guildId }).lean();

    // Filtreler
    const q = {
      status: req.query.status || 'open', // open|locked|closed|all
      tag: (req.query.tag || '').trim().toLowerCase(),
      owner: (req.query.owner || '').trim(),
      limit: Math.max(1, Math.min(+req.query.limit || 50, 200))
    };

    const ticketQuery = { guildId };
    if (q.status && q.status !== 'all') ticketQuery.status = q.status;
    if (q.tag) ticketQuery.tags = q.tag;
    if (q.owner) ticketQuery.ownerId = q.owner;

    const openCount = await Ticket.countDocuments({ guildId, status: { $in: ['open', 'locked'] } });
    const closedCount = await Ticket.countDocuments({ guildId, status: 'closed' });
    const recent = await Ticket.find(ticketQuery).sort({ updatedAt: -1 }).limit(q.limit).lean();

    const roles = [...guild.roles.cache.values()]
      .filter(r => !r.managed)
      .sort((a, b) => b.position - a.position)
      .map(r => ({ id: r.id, name: r.name }));

    const cats = [...guild.channels.cache.values()]
      .filter(c => c.type === 4)
      .map(c => ({ id: c.id, name: c.name }));

    const textChannels = [...guild.channels.cache.values()]
      .filter(c => c.type === 0)
      .map(c => ({ id: c.id, name: c.name }));

    res.render('dashboard', {
      guildId,
      guildName: guild.name,
      guildIcon: guild.iconURL?.() || null,
      cfg, deps, openCount, closedCount, recent,
      roles, cats, textChannels,
      ms,
      q
    });
  });

  // Settings update
  app.post('/dashboard/:guildId/settings', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const cfg = await getGuildConfig(guildId);
    const b = req.body;

    cfg.logChannelId = b.logChannelId || null;
    cfg.closedCategoryId = b.closedCategoryId || null;

    const parseDur = (x, current) => {
      if (x === undefined || x === null) return current;
      const s = String(x).trim();
      if (s === '' || s === '0') return 0;
      const val = ms(s);
      return typeof val === 'number' && !isNaN(val) ? val : current;
    };

    cfg.cooldownMs = parseDur(b.cooldown, cfg.cooldownMs);
    cfg.autoCloseAfterMs = parseDur(b.autoClose, cfg.autoCloseAfterMs);
    cfg.allowMultipleOpenTickets = !!b.allowMultiple;
    cfg.dmTranscripts = !!b.dmTranscripts;
    cfg.archiveInsteadOfDelete = !!b.archiveInsteadOfDelete;

    // Hızlı yanıt ekleme
    if (b.qrKey && b.qrTitle && b.qrContent) {
      const key = String(b.qrKey).toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!cfg.quickReplies.some(q => q.key === key)) {
        cfg.quickReplies.push({ key, title: String(b.qrTitle), content: String(b.qrContent) });
      }
    }
    // Hızlı yanıt silme
    if (b.qrRemoveKey) {
      cfg.quickReplies = cfg.quickReplies.filter(q => q.key !== b.qrRemoveKey);
    }

    await cfg.save();
    res.redirect(`/dashboard/${guildId}`);
  });

  // Department add/delete + custom fields
  app.post('/dashboard/:guildId/department/add', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const { key, name, supportRoleId, categoryId, emoji, description } = req.body;
    try {
      await Department.create({
        guildId,
        key: String(key).toLowerCase().replace(/[^a-z0-9_-]/g, ''),
        name,
        supportRoleId,
        categoryId,
        emoji: emoji || '📝',
        description: description || '',
        customFields: []
      });
    } catch (e) {
      console.error('[WEB] Department add error:', e.message);
    }
    res.redirect(`/dashboard/${guildId}`);
  });

  app.post('/dashboard/:guildId/department/delete', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const { key } = req.body;
    await Department.findOneAndDelete({ guildId, key });
    res.redirect(`/dashboard/${guildId}`);
  });

  app.post('/dashboard/:guildId/department/fields', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const { depKey } = req.body;
    const dep = await Department.findOne({ guildId, key: depKey });
    if (!dep) return res.redirect(`/dashboard/${guildId}`);

    const fields = [];
    for (let i = 1; i <= 4; i++) {
      const key = (req.body[`f${i}_key`] || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const label = req.body[`f${i}_label`] || '';
      const style = req.body[`f${i}_style`] || 'short';
      const required = !!req.body[`f${i}_required`];
      const maxLength = Math.max(10, Math.min(parseInt(req.body[`f${i}_max`] || '100', 10), 400));

      if (key && label) fields.push({ key, label, style, required, maxLength });
    }
    dep.customFields = fields;
    await dep.save();

    res.redirect(`/dashboard/${guildId}`);
  });

  // Ticket actions
  app.post('/dashboard/:guildId/ticket/:ticketId/close', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket || ticket.guildId !== guildId) return res.status(404).send('Ticket bulunamadı');
    await closeTicket({ client, ticket, closedBy: req.user.id, reason: 'Dashboard', deleteChannel: null });
    res.redirect(`/dashboard/${guildId}`);
  });

  app.post('/dashboard/:guildId/ticket/:ticketId/lock', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket || ticket.guildId !== guildId) return res.status(404).send('Ticket bulunamadı');
    await lockTicket({ client, ticket, lockerId: req.user.id });
    res.redirect(`/dashboard/${guildId}`);
  });

  app.post('/dashboard/:guildId/ticket/:ticketId/unlock', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket || ticket.guildId !== guildId) return res.status(404).send('Ticket bulunamadı');
    await unlockTicket({ client, ticket, unlockerId: req.user.id });
    res.redirect(`/dashboard/${guildId}`);
  });

  app.post('/dashboard/:guildId/ticket/:ticketId/reopen', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket || ticket.guildId !== guildId) return res.status(404).send('Ticket bulunamadı');
    await reopenTicket({ client, ticket, reopenedBy: req.user.id });
    res.redirect(`/dashboard/${guildId}`);
  });

  app.post('/dashboard/:guildId/ticket/:ticketId/tag-add', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket || ticket.guildId !== guildId) return res.status(404).send('Ticket bulunamadı');
    const tag = (req.body.tag || '').toLowerCase().trim().replace(/\s+/g, '-').slice(0, 20);
    if (tag && !ticket.tags.includes(tag)) ticket.tags.push(tag);
    await ticket.save();
    res.redirect(`/dashboard/${guildId}`);
  });

  app.post('/dashboard/:guildId/ticket/:ticketId/tag-remove', ensureAuth, ensureGuild, async (req, res) => {
    const guildId = req.params.guildId;
    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket || ticket.guildId !== guildId) return res.status(404).send('Ticket bulunamadı');
    const tag = (req.body.tag || '').toLowerCase().trim();
    ticket.tags = ticket.tags.filter(t => t !== tag);
    await ticket.save();
    res.redirect(`/dashboard/${guildId}`);
  });

  // Panel gönder
  app.post('/dashboard/:guildId/panel/send', ensureAuth, ensureGuild, async (req, res) => {
    const guild = client.guilds.cache.get(req.params.guildId);
    const channelId = req.body.channelId;
    const channel = guild.channels.cache.get(channelId);
    const deps = await Department.find({ guildId: guild.id });
    if (!channel || !deps.length) return res.redirect(`/dashboard/${guild.id}`);

    const { ActionRowBuilder, StringSelectMenuBuilder, EmbedBuilder } = require('discord.js');
    const menu = new StringSelectMenuBuilder()
      .setCustomId('ticket:deptselect')
      .setPlaceholder('Departman seçin')
      .addOptions(
        deps.slice(0, 25).map(d => ({
          label: d.name.slice(0, 50),
          value: d.key,
          description: d.description?.slice(0, 100) || undefined,
          emoji: d.emoji || undefined
        }))
      );

    const embed = new EmbedBuilder()
      .setColor(0x5865F2)
      .setTitle('🎫 Destek Talebi Oluştur')
      .setDescription('Aşağıdan departman seçin ve açılan formu doldurun.')
      .setFooter({ text: guild.name });

    await channel.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] });
    res.redirect(`/dashboard/${guild.id}`);
  });

  app.listen(port, () => {
    console.log(`[WEB] Dashboard http://localhost:${port}`);
  });
};