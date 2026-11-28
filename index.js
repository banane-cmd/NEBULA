import { Client, GatewayIntentBits, Partials, EmbedBuilder, SlashCommandBuilder, PermissionsBitField, REST, Routes, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType } from 'discord.js';
import Database from 'better-sqlite3';
import dotenv from 'dotenv';
dotenv.config();

// --- WEBSERVER FÜR RENDER ---
import http from 'http';
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('NEBULA is online');
});
server.listen(process.env.PORT || 3000, () => console.log('Webserver laeuft auf Port', process.env.PORT || 3000));

const COLORS = { violet: 0x8B5CF6, green: 0x22C55E, red: 0xEF4444, yellow: 0xF59E0B, pink: 0xEC4899, blue: 0x3B82F6 };
const PARALLEL_PROMPTS = [
  "Was wäre, wenn du dein 10-jähriges Ich treffen könntest?",
  "Was wäre, wenn jede Entscheidung einen Zeitstrang erzeugt?",
  "Was wäre, wenn Musik Farben sichtbar macht?",
  "Was wäre, wenn du nie wieder schlafen müsstest?",
  "Was wäre, wenn alle Sprachen morgen verschmelzen?",
  "Was wäre, wenn Memes plötzlich real werden?",
  "Was wäre, wenn du einen Tag unsichtbar wärst?",
  "Was wäre, wenn dein Leben gerade das Tutorial beendet hat?"
];
const BAD_WORDS = ["hurensohn","bastard","wichser","fick dich","nigger","kys"];
const db = new Database('nebula.db');
db.exec(`CREATE TABLE IF NOT EXISTS verifications(user_id TEXT PRIMARY KEY, verified_at INTEGER, guild_id TEXT);
CREATE TABLE IF NOT EXISTS warnings(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, mod_id TEXT, reason TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS levels(user_id TEXT PRIMARY KEY, xp INTEGER, level INTEGER);`);

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessageReactions],
  partials: [Partials.GuildMember, Partials.Message]
});

const spamMap = new Map(); const joins = []; const verifying = new Set(); const xpCooldown = new Map();
function checkSpam(id){ const now=Date.now(); const e=spamMap.get(id)||{t:[]}; e.t=e.t.filter(x=>now-x<5000); e.t.push(now); spamMap.set(id,e); return e.t.length>=5; }
function trackJoin(){ joins.push(Date.now()); while(joins[0] && Date.now()-joins[0]>60000) joins.shift(); return joins.length; }
function isRaid(){ return joins.length>8; }
function getLevel(xp){ return Math.floor(xp/500)+1; }
function xpForLevel(l){ return (l-1)*500; }

const nebulaEmbed = (o)=> new EmbedBuilder().setColor(o.color||COLORS.violet).setTitle(o.title||"").setDescription(o.desc||"").setFooter({text:"NEBULA • YOUR SPACE. YOUR PEOPLE."}).setTimestamp();
const verifEmbed = ()=> new EmbedBuilder().setColor(COLORS.violet).setTitle("✦ Verifizierung").setDescription("**YOUR SPACE. YOUR PEOPLE.**\n\n1. Lies #regeln\n2. Wähl unten deine Rollen\n3. Klick **Verifizieren**\n\nDanach verschwindet dieser Channel für dich und du siehst den ganzen Server.").setTimestamp();
const regelnEmbed = ()=> new EmbedBuilder().setColor(COLORS.violet).setTitle("📜 NEBULA REGELN").setDescription("**1.** Kein Beleidigen / Mobbing\n**2.** Kein Spam / Werbung\n**3.** Kein NSFW / Gore\n**4.** Kein Rassismus / Hass\n**5.** Keine Spoiler ohne Markierung\n**6.** Mods haben immer recht\n**7.** Hab Spaß – das ist dein Space!\n\nWarn -> Timeout -> Kick -> Ban").setFooter({text:"NEBULA • YOUR SPACE. YOUR PEOPLE."}).setTimestamp();

const TEAM_RANKS = ["Trial-Mod","Supporter","Mod","Head-Mod","Admin"];
const INTEREST_ROLES = ["Gaming","Musik","Anime","Sport","Coding","Art","Filme","K-Pop","Fashion","Essen"];
const PING_ROLES = ["Giveaway-Ping","Event-Ping","Ankuendigungs-Ping"];

// 50 EMOJIS - Namen, Bot versucht sie zu erstellen, Fehler werden ignoriert
const EMOJIS_50 = ["nebula","galaxy","sparkle","purpleheart","crown","fire","star","moon","diamond","magic","lachen","cry","wtf","sleep","angry","clown","skull","ghost","love","sus","bruh","ohno","yay","dead","awkward","gaming","controller","musik","headphone","anime","ramen","film","sport","ball","coding","pc","art","buch","essen","pizza","check","no","warn","ban","timeout","ticket","siren","lock","unlock","ping"];
// 8 SOUNDBOARD SOUNDS
const SOUNDS_8 = [
  {name:"Airhorn", emoji:"📢", url:"https://www.myinstants.com/media/sounds/airhorn.mp3"},
  {name:"Boom", emoji:"💥", url:"https://www.myinstants.com/media/sounds/vine-boom.mp3"},
  {name:"Lachen", emoji:"😂", url:"https://www.myinstants.com/media/sounds/laugh.mp3"},
  {name:"Oh No", emoji:"🙀", url:"https://www.myinstants.com/media/sounds/oh-no.mp3"},
  {name:"Gong", emoji:"🔔", url:"https://www.myinstants.com/media/sounds/gong.mp3"},
  {name:"Fart", emoji:"💨", url:"https://www.myinstants.com/media/sounds/fart.mp3"},
  {name:"Level Up", emoji:"🎉", url:"https://www.myinstants.com/media/sounds/level-up.mp3"},
  {name:"Vine Boom", emoji:"💣", url:"https://www.myinstants.com/media/sounds/vine-boom.mp3"}
];

const commands = [
  new SlashCommandBuilder().setName("setup").setDescription("Richte NEBULA KOMPLETT ein").setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder().setName("verify-info").setDescription("Verifizierung erneut schicken"),
  new SlashCommandBuilder().setName("rollen").setDescription("Interessenrollen wählen"),
  new SlashCommandBuilder().setName("hilfe").setDescription("Hilfe"),
  new SlashCommandBuilder().setName("serverinfo").setDescription("Serverinfos"),
  new SlashCommandBuilder().setName("rank").setDescription("Dein Level / XP").addUserOption(o=>o.setName("user").setDescription("User").setRequired(false)),
  new SlashCommandBuilder().setName("leaderboard").setDescription("Top 10 Level"),
  new SlashCommandBuilder().setName("frage").setDescription("Tagesfrage").addStringOption(o=>o.setName("text").setDescription("Deine Frage").setRequired(true)),
  new SlashCommandBuilder().setName("umfrage").setDescription("Umfrage").addStringOption(o=>o.setName("frage").setDescription("Deine Frage").setRequired(true)).addStringOption(o=>o.setName("optionen").setDescription("Mit , getrennt").setRequired(true)),
  new SlashCommandBuilder().setName("event").setDescription("Event").addStringOption(o=>o.setName("titel").setDescription("Titel").setRequired(true)).addStringOption(o=>o.setName("wann").setDescription("Wann?").setRequired(true)).addStringOption(o=>o.setName("beschreibung").setDescription("Beschreibung").setRequired(false)),
  new SlashCommandBuilder().setName("melden").setDescription("Melden").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund").setRequired(true)),
  new SlashCommandBuilder().setName("warn").setDescription("Warn vergeben").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("unwarn").setDescription("Alle Warns entfernen").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("timeout").setDescription("Timeout").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addIntegerOption(o=>o.setName("minuten").setDescription("Minuten").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("kick").setDescription("Kick").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.KickMembers),
  new SlashCommandBuilder().setName("ban").setDescription("Ban").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.BanMembers),
  new SlashCommandBuilder().setName("uprank").setDescription("User upranken").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ManageRoles),
  new SlashCommandBuilder().setName("downrank").setDescription("User downranken").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ManageRoles),
  new SlashCommandBuilder().setName("setrank").setDescription("Rolle direkt setzen").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addRoleOption(o=>o.setName("rolle").setDescription("Rolle").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ManageRoles),
  new SlashCommandBuilder().setName("ticket-panel").setDescription("Ticket Panel schicken").setDefaultMemberPermissions(PermissionsBitField.Flags.ManageChannels),
  new SlashCommandBuilder().setName("close").setDescription("Ticket schließen").setDefaultMemberPermissions(PermissionsBitField.Flags.ManageChannels),
  new SlashCommandBuilder().setName("lockdown").setDescription("Lockdown an/aus").addStringOption(o=>o.setName("modus").setDescription("an oder aus").setRequired(true).addChoices({name:"an",value:"an"},{name:"aus",value:"aus"})).setDefaultMemberPermissions(PermissionsBitField.Flags.ManageChannels),
  new SlashCommandBuilder().setName("security").setDescription("Security Status").setDefaultMemberPermissions(PermissionsBitField.Flags.ManageGuild),
  new SlashCommandBuilder().setName("clear").setDescription("Nachrichten löschen").addIntegerOption(o=>o.setName("anzahl").setDescription("1-100").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ManageMessages),
  new SlashCommandBuilder().setName("say").setDescription("Bot sagt was").addStringOption(o=>o.setName("text").setDescription("Text").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
].map(c=>c.toJSON());

async function postParallel(guild){ try{ const ch=guild.channels.cache.find(c=>c.name==="paralleluniversum"); if(!ch) return; const p=PARALLEL_PROMPTS[Math.floor(Math.random()*PARALLEL_PROMPTS.length)]; await ch.send({embeds:[nebulaEmbed({title:"🌌 Paralleluniversum – Tagesgedanke", desc:`**${p}**\n\nDeine Theorie? Dein Szenario? Kein richtig oder falsch – nur dein Space.`})]}).catch(()=>{}); }catch{} }

async function addXP(userId, amount, channel){
  try{
    let row = db.prepare("SELECT * FROM levels WHERE user_id=?").get(userId);
    if(!row){ db.prepare("INSERT INTO levels(user_id, xp, level) VALUES(?,?,?)").run(userId, 0, 1); row={xp:0, level:1}; }
    const newXp = row.xp + amount;
    const newLevel = getLevel(newXp);
    db.prepare("UPDATE levels SET xp=?, level=? WHERE user_id=?").run(newXp, newLevel, userId);
    if(newLevel > row.level && channel){
      await channel.send({embeds:[nebulaEmbed({color:COLORS.green, title:"🎉 Level Up!", desc:`<@${userId}> ist jetzt **Level ${newLevel}**! Weiter so!`})]}).catch(()=>{});
      // Level-Rollen vergeben
      try{
        const guild = channel.guild;
        const member = await guild.members.fetch(userId).catch(()=>null);
        if(member){
          const map = {5:"Level 5",10:"Level 10",20:"Level 20",30:"Level 30",50:"Level 50"};
          if(map[newLevel]){
            const r = guild.roles.cache.find(x=>x.name===map[newLevel]);
            if(r) await member.roles.add(r).catch(()=>{});
          }
          if(newLevel>=50){
            const vip = guild.roles.cache.find(x=>x.name==="VIP");
            if(vip) await member.roles.add(vip).catch(()=>{});
          }
        }
      }catch{}
    }
  }catch{}
}

client.once('ready', async ()=>{
  console.log(`✅ NEBULA online als ${client.user.tag}`);
  const guild = client.guilds.cache.get(process.env.GUILD_ID);
  if(guild){
    try{
      const rest=new REST({version:"10"}).setToken(process.env.DISCORD_TOKEN);
      await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), {body: commands});
      console.log("✅ Commands deployed");
    }catch(e){ console.log("Deploy Fehler:", e.message); }
  }
  setInterval(()=>{ if(guild) postParallel(guild); }, 1000*60*60*24);
  // VOICE XP alle 60 Sekunden
  setInterval(async ()=>{
    try{
      if(!guild) return;
      for(const [, ch] of guild.channels.cache){
        if(ch.type===ChannelType.GuildVoice){
          for(const [, m] of ch.members){
            if(m.user.bot || m.voice.mute || m.voice.deaf) continue;
            await addXP(m.id, 10, null);
          }
        }
      }
    }catch{}
  }, 60000);
});

client.on('guildMemberAdd', async (member)=>{
  try{
    const count = trackJoin();
    if(isRaid()){
      const logCh = member.guild.channels.cache.find(c=>c.name==="logs");
      if(logCh) logCh.send({embeds:[nebulaEmbed({color:COLORS.red, title:"🚨 RAID ALARM", desc:`Viele Joins: ${count} in 60s.`})]}).catch(()=>{});
    }
    let unv = member.guild.roles.cache.find(r=>r.name==="Unverified");
    if(unv) await member.roles.add(unv).catch(()=>{});
    // DM Willkommen
    try{ await member.send({embeds:[nebulaEmbed({title:"👋 Willkommen bei NEBULA!", desc:"Geh auf den Server, lies #regeln, wähl deine Rollen in #verifizierung und klick Verifizieren. YOUR SPACE. YOUR PEOPLE. 💜"})]}).catch(()=>{}); }catch{}
    const wCh = member.guild.channels.cache.find(c=>c.name==="willkommen");
    if(wCh) wCh.send({embeds:[nebulaEmbed({color:COLORS.pink, title:`👋 Willkommen ${member.user.username}!`, desc:`Hey <@${member.id}>! Lies #regeln und verifizier dich in #verifizierung!`})]}).catch(()=>{});
  }catch{}
});

client.on('messageCreate', async (msg)=>{
  if(msg.author.bot || !msg.guild) return;
  // XP mit Cooldown 10 Sek
  const last = xpCooldown.get(msg.author.id) || 0;
  if(Date.now()-last > 10000){ xpCooldown.set(msg.author.id, Date.now()); await addXP(msg.author.id, Math.floor(Math.random()*11)+5, msg.channel); }
  const lower = msg.content.toLowerCase();
  if(BAD_WORDS.some(w=>lower.includes(w))){
    await msg.delete().catch(()=>{});
    const warn = await msg.channel.send({embeds:[nebulaEmbed({color:COLORS.red, title:"⚠️ Wortfilter", desc:`${msg.author}, dieses Wort ist auf NEBULA nicht erlaubt.`})]}).catch(()=>null);
    setTimeout(()=>warn?.delete().catch(()=>{}), 5000);
    db.prepare("INSERT INTO warnings(user_id, mod_id, reason, created_at) VALUES(?,?,?,?)").run(msg.author.id, client.user.id, "Bad Word Filter", Date.now());
    return;
  }
  if(checkSpam(msg.author.id)){
    await msg.delete().catch(()=>{});
    await msg.channel.send({embeds:[nebulaEmbed({color:COLORS.yellow, title:"⏱️ Langsamer", desc:`${msg.author}, bitte nicht spammen.`})]}).then(m=>setTimeout(()=>m.delete().catch(()=>{}), 5000)).catch(()=>{});
  }
});

client.on('interactionCreate', async (interaction)=>{
  try{
    if(interaction.isButton()){
      if(interaction.customId === 'verify'){
        if(verifying.has(interaction.user.id)) return interaction.reply({content:"Bitte warte kurz...", ephemeral:true});
        verifying.add(interaction.user.id); setTimeout(()=>verifying.delete(interaction.user.id), 10000);
        const member = await interaction.guild.members.fetch(interaction.user.id).catch(()=>null);
        if(!member) return interaction.reply({content:"Nicht gefunden.", ephemeral:true});
        let memberRole = interaction.guild.roles.cache.find(r=>r.name==="Member");
        let unvRole = interaction.guild.roles.cache.find(r=>r.name==="Unverified");
        if(memberRole) await member.roles.add(memberRole).catch(()=>{});
        if(unvRole) await member.roles.remove(unvRole).catch(()=>{});
        db.prepare("INSERT OR REPLACE INTO verifications(user_id, verified_at, guild_id) VALUES(?,?,?)").run(interaction.user.id, Date.now(), interaction.guild.id);
        return interaction.reply({content:"✅ Verifiziert! Willkommen bei NEBULA. #verifizierung ist jetzt für dich unsichtbar. YOUR SPACE. YOUR PEOPLE.", ephemeral:true});
      }
      if(interaction.customId.startsWith('role_')){
        const roleName = interaction.customId.replace('role_','');
        const member = await interaction.guild.members.fetch(interaction.user.id).catch(()=>null);
        const role = interaction.guild.roles.cache.find(r=>r.name===roleName);
        if(!member || !role) return interaction.reply({content:"Rolle nicht gefunden.", ephemeral:true});
        if(member.roles.cache.has(role.id)){ await member.roles.remove(role); return interaction.reply({content:`❌ Rolle **${roleName}** entfernt.`, ephemeral:true}); }
        else { await member.roles.add(role); return interaction.reply({content:`✅ Rolle **${roleName}** bekommen.`, ephemeral:true}); }
      }
      if(interaction.customId === 'ticket_create'){
        const guild = interaction.guild;
        const cat = guild.channels.cache.find(c=>c.name==="🎫 TICKETS" && c.type===ChannelType.GuildCategory);
        const existing = guild.channels.cache.find(c=>c.name===`ticket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g,'')}`);
        if(existing) return interaction.reply({content:`Du hast schon ein Ticket: ${existing}`, ephemeral:true});
        const ch = await guild.channels.create({name:`ticket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g,'')}`, type: ChannelType.GuildText, parent: cat?.id, permissionOverwrites:[
          {id: guild.roles.everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: interaction.user.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory]},
        ]}).catch(()=>null);
        if(!ch) return interaction.reply({content:"Ticket konnte nicht erstellt werden.", ephemeral:true});
        const closeRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_close').setLabel('Ticket schließen').setStyle(ButtonStyle.Danger));
        await ch.send({content:`<@${interaction.user.id}> <@&${guild.roles.cache.find(r=>r.name==="Supporter")?.id || guild.roles.cache.find(r=>r.name==="Mod")?.id || ''}>`, embeds:[nebulaEmbed({title:"🎫 Neues Ticket", desc:"Beschreib dein Problem. Ein Team-Mitglied meldet sich gleich.\n\nZum Schließen unten auf den Button klicken."})], components:[closeRow]}).catch(()=>{});
        return interaction.reply({content:`✅ Ticket erstellt: ${ch}`, ephemeral:true});
      }
      if(interaction.customId === 'ticket_close'){
        await interaction.reply({content:"Ticket wird in 5 Sekunden geschlossen..."});
        setTimeout(()=>interaction.channel.delete().catch(()=>{}), 5000);
        return;
      }
      return;
    }
    if(!interaction.isChatInputCommand()) return;
    const { commandName } = interaction; const guild = interaction.guild;

    if(commandName === 'setup'){
      await interaction.deferReply({ephemeral:true});
      try{
        // ROLLEN ERSTELLEN
        const mkRole = async (name, color, perms=[])=>{
          let r = guild.roles.cache.find(x=>x.name===name);
          if(!r) r = await guild.roles.create({name, color, permissions: perms}).catch(()=>null);
          return r;
        };
        const unverifiedRole = await mkRole("Unverified", 0x808080);
        const memberRole = await mkRole("Member", COLORS.violet);
        await mkRole("VIP", 0xFFD700);
        await mkRole("Booster", 0xFF73FA);
        await mkRole("OG", 0x00FF00);
        await mkRole("Active", 0x00FFFF);
        await mkRole("Level 5", 0x3B82F6);
        await mkRole("Level 10", 0x22C55E);
        await mkRole("Level 20", 0xF59E0B);
        await mkRole("Level 30", 0xEF4444);
        await mkRole("Level 50", 0xEC4899);
        await mkRole("Trial-Mod", 0xF59E0B, [PermissionsBitField.Flags.ModerateMembers, PermissionsBitField.Flags.ManageMessages]);
        await mkRole("Supporter", 0x3B82F6, [PermissionsBitField.Flags.ModerateMembers]);
        await mkRole("Mod", 0xEF4444, [PermissionsBitField.Flags.ModerateMembers, PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.KickMembers, PermissionsBitField.Flags.ManageChannels]);
        await mkRole("Head-Mod", 0x8B5CF6, [PermissionsBitField.Flags.ModerateMembers, PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.KickMembers, PermissionsBitField.Flags.BanMembers]);
        await mkRole("Admin", 0xFF0000, [PermissionsBitField.Flags.Administrator]);
        await mkRole("Developer", 0x000000);
        await mkRole("Muted", 0x808080);
        for(const n of INTEREST_ROLES) await mkRole(n, COLORS.violet);
        for(const n of PING_ROLES) await mkRole(n, 0x808080);

        // EMOJIS - 50 versuchen, Fehler ignorieren
        try{
          for(const name of EMOJIS_50){
            if(guild.emojis.cache.find(e=>e.name===name)) continue;
            // Nutze Twemoji Bild als Quelle
            const url = `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/2728.png`;
            await guild.emojis.create({attachment: url, name: name.slice(0,32)}).catch(()=>{});
          }
        }catch{}

        // SOUNDBOARD - versuchen, Fehler ignorieren
        try{
          const rest = new REST({version:"10"}).setToken(process.env.DISCORD_TOKEN);
          for(const s of SOUNDS_8){
            try{
              const res = await fetch(s.url).catch(()=>null);
              if(!res) continue;
              const buf = Buffer.from(await res.arrayBuffer());
              const b64 = buf.toString('base64');
              await rest.post(`/guilds/${guild.id}/soundboard-sounds`, {body:{name:s.name, sound: `data:audio/mpeg;base64,${b64}`, emoji_name: s.emoji, volume: 1}}).catch(()=>{});
            }catch{}
          }
        }catch{}

        // KATEGORIEN + CHANNELS
        const mkCat = async (name)=>{ let c = guild.channels.cache.find(x=>x.name===name && x.type===ChannelType.GuildCategory); if(!c) c = await guild.channels.create({name, type: ChannelType.GuildCategory}).catch(()=>null); return c; };
        const mkCh = async (name, cat, topic, overwrites=[])=>{
          let ch = guild.channels.cache.find(x=>x.name===name);
          if(!ch) ch = await guild.channels.create({name, type: ChannelType.GuildText, parent: cat?.id, topic, permissionOverwrites: overwrites}).catch(()=>null);
          return ch;
        };
        const mkVoice = async (name, cat)=>{ let ch = guild.channels.cache.find(x=>x.name===name); if(!ch) ch = await guild.channels.create({name, type: ChannelType.GuildVoice, parent: cat?.id}).catch(()=>null); return ch; };

        const everyone = guild.roles.everyone;
        const unverifiedOnly = [
          {id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: unverifiedRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory]},
        ];
        const memberOnly = [
          {id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: unverifiedRole?.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: memberRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory]},
        ];
        const readOnlyMember = [
          {id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: unverifiedRole?.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: memberRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny:[PermissionsBitField.Flags.SendMessages]},
        ];

        const infoCat = await mkCat("✦ INFO");
        const mainCat = await mkCat("💬 MAIN");
        const funCat = await mkCat("🎮 FUN");
        const mediaCat = await mkCat("📸 MEDIA");
        const ticketCat = await mkCat("🎫 TICKETS");
        const voiceCat = await mkCat("🔊 VOICE");
        const modCat = await mkCat("🛡️ MOD");

        // INFO - Unverified sieht verifizierung, regeln, ankündigungen, ticket-panel
        const verifyCh = await mkCh("verifizierung", infoCat.id, "Verifiziere dich", [
          {id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: unverifiedRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory]},
          {id: memberRole?.id, deny:[PermissionsBitField.Flags.ViewChannel]},
        ]);
        const regelnCh = await mkCh("regeln", infoCat.id, "Regeln", [
          {id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: unverifiedRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny:[PermissionsBitField.Flags.SendMessages]},
          {id: memberRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny:[PermissionsBitField.Flags.SendMessages]},
        ]);
        const ankuendCh = await mkCh("ankündigungen", infoCat.id, "Ankündigungen", [
          {id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: unverifiedRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny:[PermissionsBitField.Flags.SendMessages]},
          {id: memberRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny:[PermissionsBitField.Flags.SendMessages]},
        ]);
        const willkommenCh = await mkCh("willkommen", infoCat.id, "Willkommen", memberOnly);
        const newsCh = await mkCh("server-news", infoCat.id, "News", readOnlyMember);

        const allgemeinCh = await mkCh("allgemein", mainCat.id, "Allgemein", memberOnly);
        const plaudernCh = await mkCh("plaudern", mainCat.id, "Plaudern", memberOnly);
        const vorstellCh = await mkCh("vorstellungen", mainCat.id, "Vorstellungen", memberOnly);
        const vorschlagCh = await mkCh("vorschläge", mainCat.id, "Vorschläge", memberOnly);
        const fragenCh = await mkCh("fragen", mainCat.id, "Fragen", memberOnly);
        const zitateCh = await mkCh("zitate", mainCat.id, "Zitate", memberOnly);
        const offtopicCh = await mkCh("off-topic", mainCat.id, "Off-Topic", memberOnly);
        const countingCh = await mkCh("counting", mainCat.id, "Counting", memberOnly);

        const parallelCh = await mkCh("paralleluniversum", funCat.id, "Tagesgedanken", memberOnly);
        const memesCh = await mkCh("memes", funCat.id, "Memes", memberOnly);
        const gamingCh = await mkCh("gaming", funCat.id, "Gaming", memberOnly);
        const musikCh = await mkCh("musik", funCat.id, "Musik", memberOnly);
        const animeCh = await mkCh("anime", funCat.id, "Anime", memberOnly);
        const botspamCh = await mkCh("bot-spam", funCat.id, "Bot Spam", memberOnly);
        const giveawayCh = await mkCh("giveaways", funCat.id, "Giveaways", memberOnly);

        const bilderCh = await mkCh("bilder", mediaCat.id, "Bilder", memberOnly);
        const clipsCh = await mkCh("clips", mediaCat.id, "Clips", memberOnly);
        const selfiesCh = await mkCh("selfies", mediaCat.id, "Selfies", memberOnly);
        const setupCh = await mkCh("setup-showcase", mediaCat.id, "Setup", memberOnly);
        const petsCh = await mkCh("pets", mediaCat.id, "Pets", memberOnly);
        const essenCh = await mkCh("essen", mediaCat.id, "Essen", memberOnly);

        const ticketPanelCh = await mkCh("ticket-panel", ticketCat.id, "Ticket Panel", [
          {id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]},
          {id: unverifiedRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny:[PermissionsBitField.Flags.SendMessages]},
          {id: memberRole?.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny:[PermissionsBitField.Flags.SendMessages]},
        ]);
        const bewerbungCh = await mkCh("bewerbungen", ticketCat.id, "Bewerbungen", readOnlyMember);

        await mkVoice("🎧 Chill Talk", voiceCat.id);
        await mkVoice("🎮 Gaming 1", voiceCat.id);
        await mkVoice("🎮 Gaming 2", voiceCat.id);
        await mkVoice("🎵 Musik", voiceCat.id);
        await mkVoice("📺 Streamen", voiceCat.id);
        await mkVoice("💤 AFK", voiceCat.id);
        const logsCh = await mkCh("logs", modCat.id, "Logs", [{id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]}]);
        const modChatCh = await mkCh("mod-chat", modCat.id, "Mod Chat", [{id: everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]}]);

        // NACHRICHTEN IN ALLE KANÄLE
        const sendSafe = async (ch, obj)=>{ if(ch) await ch.send(obj).catch(()=>{}); };
        const verifyRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('verify').setLabel('Verifizieren').setStyle(ButtonStyle.Success).setEmoji('✦'));
        const roleRows = [];
        for(let i=0;i<INTEREST_ROLES.length;i+=5){ const row=new ActionRowBuilder(); INTEREST_ROLES.slice(i,i+5).forEach(n=>row.addComponents(new ButtonBuilder().setCustomId('role_'+n).setLabel(n).setStyle(ButtonStyle.Primary))); roleRows.push(row); }

        await sendSafe(verifyCh, {embeds:[verifEmbed()], components:[verifyRow, ...roleRows]});
        await sendSafe(regelnCh, {embeds:[regelnEmbed()]});
        await sendSafe(ankuendCh, {embeds:[nebulaEmbed({title:"📢 NEBULA IST DA!", desc:"**YOUR SPACE. YOUR PEOPLE.**\n\nVerifiziert euch in #verifizierung und holt eure Rollen!\n\nViel Spaß! 💜"})]});
        await sendSafe(willkommenCh, {embeds:[nebulaEmbed({title:"👋 Willkommen!", desc:"Willkommen bei NEBULA! Lies #regeln und verifizier dich!"})]});
        await sendSafe(newsCh, {embeds:[nebulaEmbed({title:"📰 Server News", desc:"Hier kommen alle Updates und News zum Server."})]});
        await sendSafe(allgemeinCh, {embeds:[nebulaEmbed({title:"💬 Willkommen in Allgemein!", desc:"Hier quatscht man über alles. Dein Main-Chat – sei du selbst, sei nett."})]});
        await sendSafe(plaudernCh, {embeds:[nebulaEmbed({title:"💬 Plaudern", desc:"Für Random-Talk, wenn #allgemein zu voll ist."})]});
        await sendSafe(vorstellCh, {embeds:[nebulaEmbed({title:"👋 Vorstellungen", desc:"Stell dich vor: Name, Alter, Hobbys, was du zockst / hörst."})]});
        await sendSafe(vorschlagCh, {embeds:[nebulaEmbed({title:"💡 Vorschläge", desc:"Ideen für NEBULA? Schreib sie hier rein – die besten werden umgesetzt."})]});
        await sendSafe(fragenCh, {embeds:[nebulaEmbed({title:"❓ Fragen", desc:"Frag was – die Community hilft dir. Keine dumme Frage hier."})]});
        await sendSafe(zitateCh, {embeds:[nebulaEmbed({title:"💬 Zitate", desc:"Die lustigsten / dümmsten Sprüche aus dem Server – einfach hier posten."})]});
        await sendSafe(offtopicCh, {embeds:[nebulaEmbed({title:"🌀 Off-Topic", desc:"Alles was sonst nirgendwo reinpasst, kommt hier rein."})]});
        await sendSafe(countingCh, {embeds:[nebulaEmbed({title:"🔢 Counting", desc:"Zähl einfach weiter: 1, 2, 3... Wer falsch zählt, fängt von vorne an."})]});
        await sendSafe(parallelCh, {embeds:[nebulaEmbed({title:"🌌 Paralleluniversum", desc:"Jeden Tag ein neuer Tagesgedanke. Diskutier deine Theorien – es gibt kein richtig oder falsch."})]});
        await sendSafe(memesCh, {embeds:[nebulaEmbed({title:"😂 Memes", desc:"Nur die besten Memes. Kein Spam, kein geklautes Zeug ohne Credit."})]});
        await sendSafe(gamingCh, {embeds:[nebulaEmbed({title:"🎮 Gaming", desc:"Was zockst du gerade? Suchst du Mitspieler? Schreib hier + such dir Leute im Voice."})]});
        await sendSafe(musikCh, {embeds:[nebulaEmbed({title:"🎵 Musik", desc:"Was hörst du gerade? Drop deinen Song, deine Playlist, dein Lieblings-Artist."})]});
        await sendSafe(animeCh, {embeds:[nebulaEmbed({title:"🍜 Anime", desc:"Anime, Manga, Manhwa – alles hier rein. Spoiler bitte markieren!"})]});
        await sendSafe(botspamCh, {embeds:[nebulaEmbed({title:"🤖 Bot-Spam", desc:"Hier darfst du Commands spammen – /rank, /leaderboard, etc."})]});
        await sendSafe(giveawayCh, {embeds:[nebulaEmbed({title:"🎁 Giveaways", desc:"Hier gibt es Giveaways – reagier einfach um mitzumachen."})]});
        await sendSafe(bilderCh, {embeds:[nebulaEmbed({title:"📸 Bilder", desc:"Deine Bilder, dein Setup, dein Vibe – zeig was du hast."})]});
        await sendSafe(clipsCh, {embeds:[nebulaEmbed({title:"🎬 Clips", desc:"Deine besten Clips – Gaming, lustige Momente, alles."})]});
        await sendSafe(selfiesCh, {embeds:[nebulaEmbed({title:"🤳 Selfies", desc:"Zeig dich! Nur nette Kommentare – wer hatet, fliegt."})]});
        await sendSafe(setupCh, {embeds:[nebulaEmbed({title:"🖥️ Setup-Showcase", desc:"Zeig dein Setup: PC, Zimmer, Schreibtisch – flex ein bisschen."})]});
        await sendSafe(petsCh, {embeds:[nebulaEmbed({title:"🐾 Pets", desc:"Deine Haustiere – Hund, Katze, alles. Tier-Content ist immer erlaubt."})]});
        await sendSafe(essenCh, {embeds:[nebulaEmbed({title:"🍕 Essen", desc:"Was hast du heute gegessen? Schick ein Bild – wir judgen (nett)."})]});

        const ticketRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_create').setLabel('Ticket erstellen').setStyle(ButtonStyle.Primary).setEmoji('🎫'));
        await sendSafe(ticketPanelCh, {embeds:[nebulaEmbed({title:"🎫 Ticket Panel", desc:"Probleme? Fragen an Team? Report?\n\nKlick unten auf **Ticket erstellen** – nur du und das Team sehen dein Ticket."})], components:[ticketRow]});
        await sendSafe(bewerbungCh, {embeds:[nebulaEmbed({title:"📝 Bewerbungen", desc:"Willst du ins Team? Schick dem Owner eine DM mit diesem Formular:\n\n**1.** Wie heißt du / Wie alt bist du?\n**2.** Seit wann bist du auf NEBULA?\n**3.** Für welche Rolle bewirbst du dich? (Trial-Mod / Supporter / Developer)\n**4.** Warum willst du ins Team?\n**5.** Hast du schon Erfahrung als Mod / Supporter?\n**6.** Wie viel Zeit hast du pro Tag für den Server?\n**7.** Was würdest du tun, wenn 2 User sich streiten?\n**8.** Was würdest du tun, wenn dein Freund gegen Regeln verstößt?\n**9.** Was ist deine größte Stärke / Schwäche?\n**10.** Hast du schon mal jemanden gebannt / getimeoutet? Wenn ja, warum?\n\nEinfach kopieren, ausfüllen und per DM an Owner schicken!"})]});
        await sendSafe(logsCh, {embeds:[nebulaEmbed({title:"🛡️ Logs", desc:"Hier kommen alle Warns, Bans, Meldungen und Joins an."})]});
        await sendSafe(modChatCh, {embeds:[nebulaEmbed({title:"🛡️ Mod-Chat", desc:"Nur für Team – hier wird besprochen, nicht in den Public-Channels."})]});

        await interaction.editReply("✅ KOMPLETTES NEBULA Setup fertig! 25+ Channels, Rollen, Emojis, Soundboard, Tickets, Level-System, Bewerbungen – alles!");
      }catch(e){ console.error(e); await interaction.editReply("Fehler beim Setup: "+e.message).catch(()=>{}); }
    }
    else if(commandName === 'verify-info'){ const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('verify').setLabel('Verifizieren').setStyle(ButtonStyle.Success).setEmoji('✦')); await interaction.reply({embeds:[verifEmbed()], components:[row]}); }
    else if(commandName === 'rollen'){ const rows=[]; for(let i=0;i<INTEREST_ROLES.length;i+=5){ const row=new ActionRowBuilder(); INTEREST_ROLES.slice(i,i+5).forEach(n=>row.addComponents(new ButtonBuilder().setCustomId('role_'+n).setLabel(n).setStyle(ButtonStyle.Primary))); rows.push(row);} await interaction.reply({embeds:[nebulaEmbed({title:"🎭 Interessenrollen", desc:"Klick um Rollen an/aus zu machen."})], components:rows, ephemeral:true}); }
    else if(commandName === 'hilfe'){ await interaction.reply({embeds:[nebulaEmbed({title:"✦ NEBULA Hilfe", desc:"**/setup** - Server KOMPLETT einrichten\n**/rollen** - Rollen wählen\n**/rank** - Dein Level\n**/leaderboard** - Top 10\n**/uprank / downrank / setrank** - Team-Ränge\n**/ticket-panel** - Ticket Panel\n**/serverinfo** - Infos\n**/frage / umfrage / event** - Community\n**/melden / warn / timeout / kick / ban** - Mod\n**/security** - Security Status"})], ephemeral:true}); }
    else if(commandName === 'serverinfo'){ await interaction.reply({embeds:[nebulaEmbed({title:`✦ ${guild.name}`, desc:`**Member:** ${guild.memberCount}\n**Channels:** ${guild.channels.cache.size}\n**Erstellt:** <t:${Math.floor(guild.createdTimestamp/1000)}:D>\n**Owner:** <@${guild.ownerId}>`})]}); }
    else if(commandName === 'rank'){ const target = interaction.options.getUser('user') || interaction.user; const r = db.prepare("SELECT * FROM levels WHERE user_id=?").get(target.id) || {xp:0, level:1}; await interaction.reply({embeds:[nebulaEmbed({title:`⭐ ${target.username}`, desc:`**Level:** ${r.level}\n**XP:** ${r.xp} / ${xpForLevel(r.level+1)}\n\nSchreib + Voice = XP farmen!`})]}, ephemeral:true); }
    else if(commandName === 'leaderboard'){ const top = db.prepare("SELECT * FROM levels ORDER BY xp DESC LIMIT 10").all(); let txt = top.map((u,i)=>`**${i+1}.** <@${u.user_id}> – Level ${u.level} (${u.xp} XP)`).join("\n") || "Noch niemand."; await interaction.reply({embeds:[nebulaEmbed({title:"🏆 Leaderboard", desc: txt})]}); }
    else if(commandName === 'frage'){ const text = interaction.options.getString('text'); await interaction.reply({embeds:[nebulaEmbed({title:"❓ Frage", desc:`**${text}**\n\nVon ${interaction.user}`})]}); }
    else if(commandName === 'umfrage'){ const frage = interaction.options.getString('frage'); const opts = interaction.options.getString('optionen').split(',').map(s=>s.trim()).filter(Boolean).slice(0,5); await interaction.reply({embeds:[nebulaEmbed({title:`📊 ${frage}`, desc: opts.map((o,i)=>`${["1️⃣","2️⃣","3️⃣","4️⃣","5️⃣"][i]} ${o}`).join("\n")})]}); const m = await interaction.fetchReply(); const emojis = ["1️⃣","2️⃣","3️⃣","4️⃣","5️⃣"].slice(0, opts.length); for(const e of emojis) await m.react(e).catch(()=>{}); }
    else if(commandName === 'event'){ const t = interaction.options.getString('titel'); const w = interaction.options.getString('wann'); const d = interaction.options.getString('beschreibung') || "Kein Text"; await interaction.reply({embeds:[nebulaEmbed({title:`📅 Event: ${t}`, desc:`**Wann:** ${w}\n**Was:** ${d}\n\nVon ${interaction.user}`})]}); }
    else if(commandName === 'melden'){ const u = interaction.options.getUser('user'); const g = interaction.options.getString('grund'); await interaction.reply({content:`✅ Danke, ${u} wurde gemeldet.`, ephemeral:true}); const logCh = guild.channels.cache.find(c=>c.name==="logs"); if(logCh) logCh.send({embeds:[nebulaEmbed({color:COLORS.red, title:"🚨 Meldung", desc:`**Von:** ${interaction.user}\n**Gegen:** ${u}\n**Grund:** ${g}`})]}).catch(()=>{}); }
    else if(commandName === 'warn'){ const u = interaction.options.getUser('user'); const g = interaction.options.getString('grund'); db.prepare("INSERT INTO warnings(user_id, mod_id, reason, created_at) VALUES(?,?,?,?)").run(u.id, interaction.user.id, g, Date.now()); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.yellow, title:"⚠️ Warn", desc:`${u} wurde verwarnt.\n**Grund:** ${g}`})]}); }
    else if(commandName === 'unwarn'){ const u = interaction.options.getUser('user'); db.prepare("DELETE FROM warnings WHERE user_id=?").run(u.id); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.green, title:"✅ Unwarn", desc:`Alle Warns von ${u} entfernt.`})]}); }
    else if(commandName === 'timeout'){ const u = interaction.options.getUser('user'); const min = interaction.options.getInteger('minuten'); const g = interaction.options.getString('grund') || "Kein Grund"; const m = await guild.members.fetch(u.id).catch(()=>null); if(m) await m.timeout(min*60*1000, g).catch(()=>{}); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.yellow, title:"⏱️ Timeout", desc:`${u} für ${min} Minuten.\n**Grund:** ${g}`})]}); }
    else if(commandName === 'kick'){ const u = interaction.options.getUser('user'); const g = interaction.options.getString('grund') || "Kein Grund"; const m = await guild.members.fetch(u.id).catch(()=>null); if(m) await m.kick(g).catch(()=>{}); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.red, title:"👢 Kick", desc:`${u} gekickt.\n**Grund:** ${g}`})]}); }
    else if(commandName === 'ban'){ const u = interaction.options.getUser('user'); const g = interaction.options.getString('grund') || "Kein Grund"; await guild.members.ban(u.id, {reason:g}).catch(()=>{}); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.red, title:"🔨 Ban", desc:`${u} gebannt.\n**Grund:** ${g}`})]}); }
    else if(commandName === 'uprank' || commandName === 'downrank'){
      const u = interaction.options.getUser('user'); const m = await guild.members.fetch(u.id).catch(()=>null); if(!m) return interaction.reply({content:"User nicht gefunden.", ephemeral:true});
      let currentIdx = -1; for(let i=0;i<TEAM_RANKS.length;i++){ if(m.roles.cache.find(r=>r.name===TEAM_RANKS[i])) currentIdx=i; }
      let newIdx = commandName==='uprank' ? currentIdx+1 : currentIdx-1;
      if(commandName==='uprank' && currentIdx===-1) newIdx=0;
      if(newIdx<0) { // ganz entfernen
        for(const n of TEAM_RANKS){ const r=guild.roles.cache.find(x=>x.name===n); if(r) await m.roles.remove(r).catch(()=>{}); }
        return interaction.reply({embeds:[nebulaEmbed({title:"⬇️ Downrank", desc:`${u} hat jetzt keine Team-Rolle mehr.`})]});
      }
      if(newIdx>=TEAM_RANKS.length) return interaction.reply({content:"Schon max Rang (Admin).", ephemeral:true});
      for(const n of TEAM_RANKS){ const r=guild.roles.cache.find(x=>x.name===n); if(r) await m.roles.remove(r).catch(()=>{}); }
      const newRole = guild.roles.cache.find(x=>x.name===TEAM_RANKS[newIdx]);
      if(newRole) await m.roles.add(newRole).catch(()=>{});
      await interaction.reply({embeds:[nebulaEmbed({title: commandName==='uprank' ? "⬆️ Uprank" : "⬇️ Downrank", desc:`${u} ist jetzt **${TEAM_RANKS[newIdx]}**`})]});
    }
    else if(commandName === 'setrank'){ const u = interaction.options.getUser('user'); const role = interaction.options.getRole('rolle'); const m = await guild.members.fetch(u.id).catch(()=>null); if(!m) return interaction.reply({content:"User nicht gefunden.", ephemeral:true}); await m.roles.add(role).catch(()=>{}); await interaction.reply({embeds:[nebulaEmbed({title:"🎭 Setrank", desc:`${u} hat jetzt **${role.name}**`})]}); }
    else if(commandName === 'ticket-panel'){ const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_create').setLabel('Ticket erstellen').setStyle(ButtonStyle.Primary).setEmoji('🎫')); await interaction.reply({embeds:[nebulaEmbed({title:"🎫 Ticket Panel", desc:"Klick unten um ein Ticket zu erstellen."})], components:[row]}); }
    else if(commandName === 'close'){ await interaction.reply({content:"Ticket wird in 5 Sekunden geschlossen..."}); setTimeout(()=>interaction.channel.delete().catch(()=>{}), 5000); }
    else if(commandName === 'lockdown'){ const modus = interaction.options.getString('modus'); for(const ch of guild.channels.cache.values()){ if(ch.isTextBased() && ch.manageable){ await ch.permissionOverwrites.edit(guild.roles.everyone, {SendMessages: modus==="an" ? false : null}).catch(()=>{}); } } await interaction.reply({embeds:[nebulaEmbed({title: modus==="an" ? "🔒 Lockdown AN" : "🔓 Lockdown AUS", desc: modus==="an" ? "Niemand kann mehr schreiben." : "Alle können wieder schreiben."})]}); }
    else if(commandName === 'security'){ const warns = db.prepare("SELECT COUNT(*) as c FROM warnings").get().c; await interaction.reply({embeds:[nebulaEmbed({title:"🛡️ Security Status", desc:`**Joins letzte Minute:** ${joins.length}\n**Raid aktiv:** ${isRaid() ? "JA 🚨" : "Nein ✅"}\n**Warns gesamt:** ${warns}\n**Spam-Schutz:** An ✅\n**Wortfilter:** An ✅`})], ephemeral:true}); }
    else if(commandName === 'clear'){ const n = interaction.options.getInteger('anzahl'); await interaction.channel.bulkDelete(n, true).catch(()=>{}); await interaction.reply({content:`✅ ${n} Nachrichten gelöscht.`, ephemeral:true}); }
    else if(commandName === 'say'){ const t = interaction.options.getString('text'); await interaction.reply({content:"Gesendet!", ephemeral:true}); await interaction.channel.send(t); }
  }catch(e){ console.error(e); if(interaction && !interaction.replied) await interaction.reply({content:"Fehler: "+e.message, ephemeral:true}).catch(()=>{}); }
});

client.login(process.env.DISCORD_TOKEN);
