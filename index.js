require('dotenv').config();

// CLIENT_ID خاوي فـ .env، هاد الشي كيمنع تسجيل الأوامر (Slash Commands) وكيعطل الداشبورد كاملة.
// نستخرجوه أوتوماتيك من التوكن ديال البوت (آيدي البوت هو نفسو الـ Application ID فمعظم الحالات).
if (!process.env.CLIENT_ID && process.env.DISCORD_TOKEN) {
  try {
    process.env.CLIENT_ID = Buffer.from(process.env.DISCORD_TOKEN.split('.')[0], 'base64').toString();
    console.log(`[Config] CLIENT_ID ماكانش معمر فـ .env، تم استخراجه أوتوماتيك من التوكن: ${process.env.CLIENT_ID}`);
  } catch (e) {
    console.error('[Config] فشل استخراج CLIENT_ID من DISCORD_TOKEN، خاصك تحطو يدويا فـ .env:', e.message);
  }
}

require('./utils/emojiReplacer');
require('./utils/replyInterceptor');
require('dns').setDefaultResultOrder('ipv4first');
const { Client, GatewayIntentBits, Collection, Partials } = require('discord.js');
const fs = require('fs');
const path = require('path');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.GuildMember, Partials.User]
});

client.commands = new Collection();
client.prefixCommands = new Collection();
client.inviteCache = new Map();
client.voiceSessions = new Map();

const { setupMusic } = require('./utils/music');
setupMusic(client);

const ACTIVE_COMMAND_DIRS = ['admin', 'greet', 'invite', 'levels', 'protection', 'automation', 'ticket', 'public', 'utils', 'music', 'economy', 'giveaway'];

for (const dir of ACTIVE_COMMAND_DIRS) {
  const dirPath = path.join(__dirname, 'commands', dir);
  if (!fs.existsSync(dirPath)) continue;
  const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.js'));
  for (const file of files) {
    const cmd = require(path.join(dirPath, file));
    if (cmd.data && cmd.execute) {
      cmd.category = dir;
      client.commands.set(cmd.data.name, cmd);
      console.log(`Loaded slash: ${cmd.data.name} (${dir})`);
    }
  }
}

const { REST } = require('@discordjs/rest');
const { Routes } = require('discord-api-types/v10');

const commandsJson = [];
for (const [_, cmd] of client.commands) {
  commandsJson.push(cmd.data.toJSON());
}

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

// نديرو ديبلوي GLOBAL بس (ماشي فـ سيرفر معين)، باش يكون كل أمر مسجل مرة وحدة فقط
// ويبان مرة وحدة فـ كل سيرفر (القديم والجديد). ملاحظة مهمة: تسجيل نفس الأمر عالميا
// وفـ سيرفر محدد (GUILD_ID) فنفس الوقت كيخلي ديسكورد يبين الأمر مرتين (مكرر) فهاد
// السيرفر بالذات، حيت كيتحسبو كأمرين مختلفين. هادشي هو السبب اللي كانو الأوامر
// بحال /jail add بانت مدبلة. دابا كنستعملو غير الـ global، وكنمسحو تلقائيا أي
// أوامر قديمة كانت مسجلة خصيصا فـ GUILD_ID (إيلا كان معمر) باش نتخلصو من التكرار
// اللي كان تسجل من قبل.

(async () => {
  try {
    await rest.put(
      Routes.applicationCommands(process.env.CLIENT_ID),
      { body: commandsJson }
    );
    console.log(`Auto-deployed ${commandsJson.length} commands globally`);

    const guildId = process.env.GUILD_ID;
    if (guildId) {
      // تنظيف: نمسحو أي أوامر كانت مسجلة خصيصا فهاد الجيلد من قبل، باش ما يبقاوش
      // مكررين مع الأوامر العالمية.
      await rest.put(
        Routes.applicationGuildCommands(process.env.CLIENT_ID, guildId),
        { body: [] }
      );
      console.log(`Cleared any leftover guild-specific commands in ${guildId} to prevent duplicates`);
    }
  } catch (error) {
    console.error('Failed to auto-deploy commands:', error);
  }
})();

const prefixDir = path.join(__dirname, 'commands', 'prefix');
if (fs.existsSync(prefixDir)) {
  const files = fs.readdirSync(prefixDir).filter(f => f.endsWith('.js'));
  for (const file of files) {
    const cmd = require(path.join(prefixDir, file));
    if (cmd.name && cmd.execute) {
      client.prefixCommands.set(cmd.name, cmd);
      console.log(`Loaded prefix: ${cmd.name}`);
    }
  }
}

const eventsDir = path.join(__dirname, 'events');
const eventFiles = fs.readdirSync(eventsDir).filter(f => f.endsWith('.js'));

for (const file of eventFiles) {
  const event = require(path.join(eventsDir, file));
  if (event.once) {
    client.once(event.name, (...args) => event.execute(...args));
  } else {
    client.on(event.name, (...args) => event.execute(...args));
  }
  console.log(`Loaded event: ${event.name}`);
}

process.on('unhandledRejection', err => {
  console.error('[Unhandled Rejection]', err);
});

process.on('uncaughtException', err => {
  console.error('[Uncaught Exception]', err);
});

require('./dashboard/server')(client);

client.login(process.env.DISCORD_TOKEN);
