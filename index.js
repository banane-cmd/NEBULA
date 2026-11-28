import { Client, GatewayIntentBits, Partials, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionsBitField, REST, Routes } from 'discord.js';
import dotenv from 'dotenv';
import Database from 'better-sqlite3';
import http from 'http';
dotenv.config();

// === RENDER KEEPALIVE (für UptimeRobot) ===
http.createServer((req,res)=>{ res.writeHead(200); res.end('NEBULA online - YOUR SPACE. YOUR PEOPLE.'); }).listen(process.env.PORT || 3000);

const COLORS = { violet: 0x7C3AED, lavendel: 0xA78BFA, pink: 0xEC4899, blue: 0x3B82F6 };
const STRUCTURE = {
  WILLKOMMEN: { cat: "✦ WILLKOMMEN", chans: [{n:"begrüßung",t:"text"},{n:"regeln",t:"text"},{n:"verifizierung",t:"text"},{n:"ankündigungen",t:"text"},{n:"rollen",t:"text"},{n:"vorstellungen",t:"text"}] },
  GEMEINSCHAFT: { cat: "✦ GEMEINSCHAFT", chans: [{n:"plauderecke",t:"text"},{n:"tagesfrage",t:"text"},{n:"memes",t:"text"},{n:"bilder-ecke",t:"text"},{n:"fragen-und-hilfe",t:"text"},{n:"alltag",t:"text"}] },
  INTERESSEN: { cat: "✦ INTERESSEN", chans: [{n:"spielecke",t:"text"},{n:"mitspieler-suche",t:"text"},{n:"filme-und-serien",t:"text"},{n:"technik-und-gadgets",t:"text"},{n:"paralleluniversum",t:"text",topic:"Was-wäre-wenn? Alternative Realitäten"},{n:"empfehlungen",t:"text"}] },
  SPRACH: { cat: "✦ SPRACHKANÄLE", chans: [{n:"Plauderrunde",t:"voice"},{n:"Chill-Lounge",t:"voice"},{n:"Spieleabend",t:"voice"},{n:"Eventraum",t:"voice"}] },
  EVENTS: { cat: "✦ VERANSTALTUNGEN", chans: [{n:"veranstaltungen",t:"text"},{n:"veranstaltungs-chat",t:"text"},{n:"abstimmungen",t:"text"},{n:"gemeinschafts-awards",t:"text"}] },
  TEAM: { cat: "✦ TEAM (PRIVAT)", private:true, chans: [{n:"team-chat",t:"text"},{n:"team-planung",t:"text"},{n:"meldungen",t:"text"},{n:"moderations-warteschlange",t:"text"},{n:"moderations-protokolle",t:"text"},{n:"sicherheits-alarm",t:"text"},{n:"bot-befehle",t:"text"},{n:"team-bewerbungen",t:"text"},{n:"team-besprechung",t:"voice"}] }
};
const ROLES = [
  {name:"Owner",color:"#FFD700",hoist:true},{name:"Admin",color:"#7C3AED",hoist:true},{name:"Head Moderator",color:"#3B82F6"},{name:"Moderator",color:"#3B82F6"},{name:"Trial Moderator",color:"#93C5FD"},
  {name:"Event-Team",color:"#EC4899"},{name:"Support-Team",color:"#22D3EE"},{name:"OG Member",color:"#A78BFA"},{name:"Member",color:"#D1D5DB"},{name:"Newcomer",color:"#4B5563"},
  {name:"Gaming",color:"#A78BFA"},{name:"Musik",color:"#8B5CF6"},{name:"Filme und Serien",color:"#EC4899"},{name:"Kreativität",color:"#F59E0B"},{name:"Social",color:"#10B981"},{name:"Nachteule",color:"#1F2937"},{name:"Frühaufsteher",color:"#FEF3C7"},
  {name:"Warn 1",color:"#F59E0B"},{name:"Warn 2",color:"#F97316"},{name:"Warn 3",color:"#EF4444"}
];
const PARALLEL_PROMPTS = [
  "Was wäre, wenn Träume echte Parallelwelten wären?",
  "Was wäre, wenn du 24h lang Gedanken hören könntest?",
  "Was wäre, wenn das Internet nur nachts existieren würde?",
  "Was wäre, wenn Tiere sprechen könnten, aber nur lügen?",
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
db.exec(`CREATE TABLE IF NOT EXISTS verifications(user_id TEXT PRIMARY KEY, verified_at INTEGER, guild_id TEXT); CREATE TABLE IF NOT EXISTS warnings(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, mod_id TEXT, reason TEXT, created_at INTEGER);`);

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildVoiceStates],
  partials: [Partials.GuildMember, Partials.Message]
});

const spamMap = new Map(); const joins = []; const auditLog = []; const verifying = new Set();
function checkSpam(id){ const now=Date.now(); const e=spamMap.get(id)||{t:[]}; e.t=e.t.filter(x=>now-x<5000); e.t.push(now); spamMap.set(id,e); return e.t.length>=5; }
function trackJoin(){ joins.push(Date.now()); while(joins[0] && Date.now()-joins[0]>60000) joins.shift(); return joins.length; }
function isRaid(){ return joins.length>8; }
function trackAudit(a){ auditLog.push({a,time:Date.now()}); while(auditLog[0] && Date.now()-auditLog[0].time>120000) auditLog.shift(); return auditLog.filter(x=>x.a===a).length>3; }

const nebulaEmbed = (o)=> new EmbedBuilder().setColor(o.color||COLORS.violet).setTitle(o.title||"").setDescription(o.desc||"").setFooter({text:"NEBULA • YOUR SPACE. YOUR PEOPLE."}).setTimestamp();
const verifEmbed = ()=> new EmbedBuilder().setColor(COLORS.violet).setTitle("✦ Verifizierung").setDescription("**YOUR SPACE. YOUR PEOPLE.**\n\nKlicke auf **Verifizieren** unten.\nDu bekommst **Member** und alle Channels.");

const commands = [
  new SlashCommandBuilder().setName("setup").setDescription("Richte NEBULA ein").setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder().setName("verify-info").setDescription("Erklärt Verifizierung"),
  new SlashCommandBuilder().setName("rollen").setDescription("Interessenrollen"),
  new SlashCommandBuilder().setName("hilfe").setDescription("Hilfe"),
  new SlashCommandBuilder().setName("serverinfo").setDescription("Serverinfos"),
  new SlashCommandBuilder().setName("frage").setDescription("Tagesfrage").addStringOption(o=>o.setName("text").setRequired(true)),
  new SlashCommandBuilder().setName("umfrage").setDescription("Umfrage").addStringOption(o=>o.setName("frage").setRequired(true)).addStringOption(o=>o.setName("optionen").setDescription("Mit , getrennt").setRequired(true)),
  new SlashCommandBuilder().setName("event").setDescription("Event").addStringOption(o=>o.setName("titel").setRequired(true)).addStringOption(o=>o.setName("wann").setRequired(true)).addStringOption(o=>o.setName("beschreibung").setRequired(false)),
  new SlashCommandBuilder().setName("melden").setDescription("Melden").addUserOption(o=>o.setName("user").setRequired(true)).addStringOption(o=>o.setName("grund").setRequired(true)),
  new SlashCommandBuilder().setName("warn").setDescription("Warn vergeben").addUserOption(o=>o.setName("user").setRequired(true)).addStringOption(o=>o.setName("grund").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("unwarn").setDescription("Alle Warns + Warn-Rollen entfernen").addUserOption(o=>o.setName("user").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("timeout").setDescription("Timeout").addUserOption(o=>o.setName("user").setRequired(true)).addIntegerOption(o=>o.setName("minuten").setRequired(true)).addStringOption(o=>o.setName("grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("kick").setDescription("Kick").addUserOption(o=>o.setName("user").setRequired(true)).addStringOption(o=>o.setName("grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.KickMembers),
  new SlashCommandBuilder().setName("ban").setDescription("Ban").addUserOption(o=>o.setName("user").setRequired(true)).addStringOption(o=>o.setName("grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.BanMembers),
  new SlashCommandBuilder().setName("lockdown").setDescription("Lockdown an/aus").addStringOption(o=>o.setName("modus").setRequired(true).addChoices({name:"an",value:"an"},{name:"aus",value:"aus"})).setDefaultMemberPermissions(PermissionsBitField.Flags.ManageChannels),
  new SlashCommandBuilder().setName("security").setDescription("Security Status").setDefaultMemberPermissions(PermissionsBitField.Flags.ManageGuild),
].map(c=>c.toJSON());

if(process.argv.includes("--deploy")){ const rest=new REST({version:"10"}).setToken(process.env.DISCORD_TOKEN); await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), {body: commands}); console.log("✅ Commands deployed"); process.exit(0); }

async function postParallel(guild){ const ch=guild.channels.cache.find(c=>c.name==="paralleluniversum"); if(!ch) return; const p=PARALLEL_PROMPTS[Math.floor(Math.random()*PARALLEL_PROMPTS.length)]; const e=new EmbedBuilder().setColor(COLORS.violet).setTitle("🌌 Paralleluniversum – Tagesgedanke").setDescription(`**${p}**\n\nDeine Theorie? Dein Szenario? Kein richtig oder falsch – nur dein Space.`).setFooter({text:"NEBULA • Reagiere mit 💭"}); await ch.send({embeds:[e]}).catch(()=>{}); }

// === WARN ROLLEN SYSTEM - KEIN AUTO BAN / KEIN AUTO KICK ===
async function autoPunish(member, guild, grund, dauerMin) {
  if (!member || member.permissions.has("ManageMessages")) return;
  const row = db.prepare("SELECT COUNT(*) as c FROM warnings WHERE user_id = ?").get(member.id);
  const count = (row?.c || 0) + 1;
  const warnLevel = Math.min(count, 3);
  db.prepare("INSERT INTO warnings(user_id, mod_id, reason, created_at) VALUES (?,?,?,?)").run(member.id, "AUTO-BOT", grund, Date.now());
  const warn1 = guild.roles.cache.find(r=>r.name==="Warn 1");
  const warn2 = guild.roles.cache.find(r=>r.name==="Warn 2");
  const warn3 = guild.roles.cache.find(r=>r.name==="Warn 3");
  const newRole = warnLevel===1 ? warn1 : warnLevel===2 ? warn2 : warn3;
  try {
    if (warn1) await member.roles.remove(warn1).catch(()=>{});
    if (warn2) await member.roles.remove(warn2).catch(()=>{});
    if (warn3) await member.roles.remove(warn3).catch(()=>{});
    if (newRole) await member.roles.add(newRole).catch(()=>{});
    if (dauerMin) await member.timeout(dauerMin * 60 * 1000, grund).catch(()=>{});
    await member.send(`⚠️ NEBULA Warn ${warnLevel}/3\nGrund: ${grund}\nDu hast jetzt die Rolle **Warn ${warnLevel}**\nBei Warn 3 entscheidet das Team manuell.`).catch(()=>{});
  } catch {}
  const logCh = guild.channels.cache.find(c=>c.name==="moderations-protokolle");
  const protokoll = new EmbedBuilder().setColor(warnLevel===1 ? 0xF59E0B : warnLevel===2 ? 0xF97316 : 0xEF4444).setTitle(`⚖️ Warn ${warnLevel}`).setDescription(`**User:** ${member}\n**Grund:** ${grund}\n**Rolle:** Warn ${warnLevel}\n**Timeout:** ${dauerMin} Min\n**Warns gesamt:** ${count}\n\n*Kein Auto-Kick / Auto-Ban - Team entscheidet*`);
  logCh?.send({embeds:[protokoll]});
}

client.on("ready", ()=>{
  console.log(`✅ NEBULA online als ${client.user.tag}`);
  setInterval(async ()=>{
    const now=new Date(); if(now.getHours()===10 && now.getMinutes()===0){ for(const g of client.guilds.cache.values()) await postParallel(g); }
  }, 60*1000);
});

client.on("guildMemberAdd", async (member)=>{
  const newcomer=member.guild.roles.cache.find(r=>r.name==="Newcomer"); if(newcomer) await member.roles.add(newcomer).catch(()=>{});
  const count=trackJoin(); if(isRaid()){ const sec=member.guild.channels.cache.find(c=>c.name==="sicherheits-alarm"); sec?.send(`🚨 Raid: ${count} Joins / 60s – ${member.user.tag} – /lockdown an`); }
});

client.on("messageCreate", async (msg)=>{
  if(msg.author.bot || !msg.guild) return;
  const member = msg.member;
  const lower = msg.content.toLowerCase();
  if (BAD_WORDS.some(w=>lower.includes(w))) {
    await msg.delete().catch(()=>{});
    await autoPunish(member, msg.guild, `Beleidigung`, 10);
    await msg.channel.send(`${member} Nachricht gelöscht - Warn 1/2/3 + Timeout`).then(m=>setTimeout(()=>m.delete().catch(()=>{}), 5000));
    return;
  }
  if (/(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)/i.test(msg.content)) {
    await msg.delete().catch(()=>{});
    await autoPunish(member, msg.guild, "Werbung / Invite-Link", 30);
    return;
  }
  if(checkSpam(msg.author.id)){
    await msg.delete().catch(()=>{});
    await autoPunish(member, msg.guild, "Spam", 10);
    try{ await msg.channel.setRateLimitPerUser(5);}catch{}
    return;
  }
  if (msg.content.length > 15 && msg.content.replace(/[^A-ZÄÖÜ]/g,"").length / msg.content.length > 0.8) {
    await msg.delete().catch(()=>{});
    await autoPunish(member, msg.guild, "Caps-Spam", 5);
    return;
  }
});

client.on("channelDelete", (ch)=>{ if(!ch.guild) return; if(trackAudit("channelDelete")){ const sec=ch.guild.channels.cache.find(c=>c.name==="sicherheits-alarm"); sec?.send(`🚨 Anti-Nuke: Viele Kanäle gelöscht! #${ch.name}`); } });
client.on("roleDelete", (r)=>{ if(!r.guild) return; if(trackAudit("roleDelete")){ const sec=r.guild.channels.cache.find(c=>c.name==="sicherheits-alarm"); sec?.send(`🚨 Anti-Nuke: Viele Rollen gelöscht! ${r.name}`); } });

client.on("interactionCreate", async (i)=>{
  try{
    if(i.isButton()){
      if(i.customId==="nebula_verify"){
        if(verifying.has(i.user.id)) return i.reply({content:"⏳ Läuft schon!", ephemeral:true});
        verifying.add(i.user.id); await i.deferReply({ephemeral:true});
        const guild=i.guild; const newcomerRole=guild.roles.cache.find(r=>r.name==="Newcomer"); const memberRole=guild.roles.cache.find(r=>r.name==="Member");
        if(!memberRole){ verifying.delete(i.user.id); return i.editReply("❌ Member-Rolle fehlt. /setup"); }
        if(i.member.roles.cache.has(memberRole.id)){ verifying.delete(i.user.id); return i.editReply("Bereits verifiziert! ✨"); }
        await i.member.roles.remove(newcomerRole).catch(()=>{}); await i.member.roles.add(memberRole);
        db.prepare("INSERT OR REPLACE INTO verifications VALUES (?,?,?)").run(i.user.id, Date.now(), guild.id);
        const begrüßung=guild.channels.cache.find(c=>c.name==="begrüßung"); begrüßung?.send({embeds:[nebulaEmbed({title:`Willkommen ${i.user.username}! 🚀`, desc:`Schön dass du da bist! Rollen in #rollen, Vorstellung in #vorstellungen.`})]});
        await i.editReply("✅ Verifiziert! Alle Kanäle freigeschaltet. 🌌"); setTimeout(()=>verifying.delete(i.user.id),5000); return;
      }
      if(i.customId.startsWith("role_")){ const rn=i.customId.replace("role_",""); const role=i.guild.roles.cache.find(r=>r.name===rn); if(!role) return i.reply({content:"Rolle fehlt", ephemeral:true}); if(i.member.roles.cache.has(role.id)){ await i.member.roles.remove(role); return i.reply({content:`❌ ${rn} entfernt`, ephemeral:true}); } else { await i.member.roles.add(role); return i.reply({content:`✅ ${rn} hinzugefügt`, ephemeral:true}); } }
      if(i.customId==="setup_confirm"){
        await i.update({content:"⏳ Richte NEBULA ein...", embeds:[], components:[]}); const guild=i.guild;
        for(const rc of ROLES){ if(!guild.roles.cache.some(r=>r.name===rc.name)) await guild.roles.create({name:rc.name, color:rc.color, hoist:rc.hoist||false, reason:"NEBULA Setup"}).catch(()=>{}); }
        await guild.roles.fetch(); const newcomerRole=guild.roles.cache.find(r=>r.name==="Newcomer"); const memberRole=guild.roles.cache.find(r=>r.name==="Member"); const teamRoles=["Owner","Admin","Head Moderator","Moderator","Trial Moderator","Event-Team","Support-Team"].map(n=>guild.roles.cache.find(r=>r.name===n)).filter(Boolean);
        for(const catData of Object.values(STRUCTURE)){ let category=guild.channels.cache.find(c=>c.type===ChannelType.GuildCategory && c.name===catData.cat); if(!category) category=await guild.channels.create({name:catData.cat, type:ChannelType.GuildCategory}); let overwrites=[]; if(catData.private){ overwrites.push({id:guild.roles.everyone.id, deny:[PermissionsBitField.Flags.ViewChannel]}); for(const tr of teamRoles) overwrites.push({id:tr.id, allow:[PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.Connect]}); } else { if(newcomerRole && catData.cat!=="✦ WILLKOMMEN") overwrites.push({id:newcomerRole.id, deny:[PermissionsBitField.Flags.ViewChannel]}); } try{ await category.permissionOverwrites.set(overwrites);}catch{} for(const ch of catData.chans){ if(guild.channels.cache.some(c=>c.name===ch.n)) continue; const type=ch.t==="voice"?ChannelType.GuildVoice:ChannelType.GuildText; const created=await guild.channels.create({name:ch.n, type, parent:category.id, topic:ch.topic||""}); if(["ankündigungen","fragen-und-hilfe","verifizierung"].includes(ch.n) && newcomerRole){ if(ch.n==="verifizierung"){ await created.permissionOverwrites.edit(guild.roles.everyone, {ViewChannel:false}).catch(()=>{}); await created.permissionOverwrites.edit(newcomerRole, {ViewChannel:true, SendMessages:true}).catch(()=>{}); if(memberRole) await created.permissionOverwrites.edit(memberRole, {ViewChannel:false}).catch(()=>{}); } else { await created.permissionOverwrites.edit(newcomerRole, {ViewChannel:true}).catch(()=>{}); } } } }
        const verifCh=guild.channels.cache.find(c=>c.name==="verifizierung"); if(verifCh){ const embed=verifEmbed(); const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("nebula_verify").setLabel("Verifizieren ✨").setStyle(ButtonStyle.Success)); const msgs=await verifCh.messages.fetch({limit:5}).catch(()=>null); if(!msgs || !Array.from(msgs.values()).some(m=>m.author.id===guild.members.me.id)) await verifCh.send({embeds:[embed], components:[row]}).catch(()=>{}); }
        const rollenCh=guild.channels.cache.find(c=>c.name==="rollen"); if(rollenCh){ const embed=new EmbedBuilder().setColor(COLORS.lavendel).setTitle("✦ Wähle deine Interessen").setDescription("🎮 Gaming\n🎵 Musik\n🎬 Filme und Serien\n🎨 Kreativität\n💬 Social\n🦉 Nachteule\n☀️ Frühaufsteher"); const row1=new ActionRowBuilder().addComponents(["Gaming","Musik","Filme und Serien","Kreativität"].map(r=>new ButtonBuilder().setCustomId(`role_${r}`).setLabel(r).setStyle(ButtonStyle.Secondary))); const row2=new ActionRowBuilder().addComponents(["Social","Nachteule","Frühaufsteher"].map(r=>new ButtonBuilder().setCustomId(`role_${r}`).setLabel(r).setStyle(ButtonStyle.Secondary))); await rollenCh.send({embeds:[embed], components:[row1,row2]}).catch(()=>{}); }
        await postParallel(guild); await i.followUp({content:"✅ **NEBULA fertig!**\n• Rollen & Kanäle erstellt\n• Newcomer sieht nur 3 Kanäle\n• #verifizierung aktiv\n• #paralleluniversum Daily 10:00 aktiv\n• Warn-Rollen aktiv\n\n/hilfe", ephemeral:true}); return;
      }
      if(i.customId==="setup_cancel") return i.update({content:"❌ Abgebrochen.", embeds:[], components:[]});
    }
    if(!i.isChatInputCommand()) return;
    const g=i.guild;
    if(i.commandName==="setup"){ await i.deferReply({ephemeral:true}); await g.roles.fetch(); await g.channels.fetch(); const exR=g.roles.cache.map(r=>r.name); const missR=ROLES.filter(r=>!exR.includes(r.name)).map(r=>r.name); const exC=g.channels.cache.map(c=>c.name); let missC=[]; for(const cat of Object.values(STRUCTURE)) for(const ch of cat.chans) if(!exC.includes(ch.n)) missC.push(ch.n); const preview=new EmbedBuilder().setColor(COLORS.violet).setTitle("✦ NEBULA Setup – Vorschau").setDescription(`**Zu erstellen Rollen:** ${missR.join(", ")||"Keine"}\n**Zu erstellen Kanäle:** ${missC.join(", ")||"Keine"}\n\n**Sicherheit:**\n• Keine Duplikate\n• Nichts wird überschrieben\n• Newcomer nur 3 Kanäle\n• Team privat`).setFooter({text:"NEBULA • Bestätigung erforderlich"}); const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("setup_confirm").setLabel("Bestätigen & Einrichten").setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId("setup_cancel").setLabel("Abbrechen").setStyle(ButtonStyle.Secondary)); await i.editReply({embeds:[preview], components:[row]}); }
    if(i.commandName==="verify-info") await i.reply({embeds:[verifEmbed()], ephemeral:true});
    if(i.commandName==="rollen"){ const embed=new EmbedBuilder().setColor(COLORS.lavendel).setTitle("✦ Wähle deine Interessen").setDescription("🎮 Gaming\n🎵 Musik\n🎬 Filme und Serien\n🎨 Kreativität\n💬 Social\n🦉 Nachteule\n☀️ Frühaufsteher"); const row1=new ActionRowBuilder().addComponents(["Gaming","Musik","Filme und Serien","Kreativität"].map(r=>new ButtonBuilder().setCustomId(`role_${r}`).setLabel(r).setStyle(ButtonStyle.Secondary))); const row2=new ActionRowBuilder().addComponents(["Social","Nachteule","Frühaufsteher"].map(r=>new ButtonBuilder().setCustomId(`role_${r}`).setLabel(r).setStyle(ButtonStyle.Secondary))); await i.reply({embeds:[embed], components:[row1,row2], ephemeral:true}); }
    if(i.commandName==="hilfe"){ const embed=new EmbedBuilder().setColor(COLORS.violet).setTitle("NEBULA Hilfe").setDescription("**Community:** /frage /umfrage /event /rollen /serverinfo /verify-info\n**Mod:** /melden /warn /unwarn /timeout /kick /ban\n**Security:** /lockdown /security /setup\n**Paralleluniversum:** Täglich 10:00 automatisch\n**Warns:** Warn 1 gelb / Warn 2 orange / Warn 3 rot - Kein Auto-Ban/Kick"); await i.reply({embeds:[embed], ephemeral:true}); }
    if(i.commandName==="serverinfo"){ const embed=new EmbedBuilder().setColor(COLORS.violet).setTitle(g.name).setDescription(`Members: ${g.memberCount}\nNEBULA – YOUR SPACE. YOUR PEOPLE.`).setThumbnail(g.iconURL()); await i.reply({embeds:[embed]}); }
    if(i.commandName==="frage"){ const text=i.options.getString("text"); const ch=g.channels.cache.find(c=>c.name==="tagesfrage"); const embed=new EmbedBuilder().setColor(COLORS.lavendel).setTitle("🌌 Tagesfrage").setDescription(text).setFooter({text:`Von ${i.user.tag}`}); await (ch||i.channel).send({embeds:[embed]}); await i.reply({content:"✅ Gepostet!", ephemeral:true}); }
    if(i.commandName==="umfrage"){ const frage=i.options.getString("frage"); const opts=i.options.getString("optionen").split(",").map(s=>s.trim()).slice(0,10); const embed=new EmbedBuilder().setColor(COLORS.violet).setTitle("📊 "+frage).setDescription(opts.map((o,idx)=>`${idx+1}. ${o}`).join("\n")); const msg=await i.reply({embeds:[embed], fetchReply:true}); for(let k=0;k<opts.length;k++) await msg.react(`${k+1}️⃣`).catch(()=>{}); }
    if(i.commandName==="event"){ const titel=i.options.getString("titel"); const wann=i.options.getString("wann"); const desc=i.options.getString("beschreibung")||""; const ch=g.channels.cache.find(c=>c.name==="veranstaltungen"); const embed=new EmbedBuilder().setColor(COLORS.pink).setTitle("🎉 "+titel).setDescription(`**Wann:** ${wann}\n${desc}`).setFooter({text:`Von ${i.user.tag}`}); await (ch||i.channel).send({embeds:[embed]}); await i.reply({content:"✅ Event gepostet!", ephemeral:true}); }
    if(i.commandName==="melden"){ const user=i.options.getUser("user"); const grund=i.options.getString("grund"); const ch=g.channels.cache.find(c=>c.name==="meldungen")||g.channels.cache.find(c=>c.name==="moderations-warteschlange"); const embed=new EmbedBuilder().setColor(COLORS.violet).setTitle("📩 Meldung").setDescription(`**Gemeldet:** ${user}\n**Von:** ${i.user}\n**Grund:** ${grund}`); ch?.send({embeds:[embed]}); await i.reply({content:"✅ An Team weitergeleitet.", ephemeral:true}); }
    if(i.commandName==="warn"){ const user=i.options.getUser("user"); const grund=i.options.getString("grund"); const m=await g.members.fetch(user.id).catch(()=>null); if(!m) return i.reply({content:"Nicht gefunden", ephemeral:true}); const row=db.prepare("SELECT COUNT(*) as c FROM warnings WHERE user_id = ?").get(user.id); const count=(row?.c||0)+1; const level=Math.min(count,3); const dauer=level===1?10:level===2?30:60; await autoPunish(m, g, grund, dauer); await i.reply(`✅ ${user} hat jetzt **Warn ${level}** - ${dauer} Min Timeout`); }
    if(i.commandName==="unwarn"){ const user=i.options.getUser("user"); const m=await g.members.fetch(user.id).catch(()=>null); if(!m) return i.reply({content:"Nicht gefunden", ephemeral:true}); db.prepare("DELETE FROM warnings WHERE user_id = ?").run(user.id); for(const rn of ["Warn 1","Warn 2","Warn 3"]){ const r=g.roles.cache.find(x=>x.name===rn); if(r) await m.roles.remove(r).catch(()=>{}); } await m.timeout(null).catch(()=>{}); await i.reply(`✅ Alle Warns von ${user} entfernt`); }
    if(i.commandName==="timeout"){ const user=i.options.getUser("user"); const min=i.options.getInteger("minuten"); const grund=i.options.getString("grund")||"Kein Grund"; const m=await g.members.fetch(user.id).catch(()=>null); if(!m) return i.reply({content:"Nicht gefunden", ephemeral:true}); await m.timeout(min*60*1000, grund); await i.reply(`✅ ${user.tag} ${min} Min`); }
    if(i.commandName==="kick"){ const user=i.options.getUser("user"); const grund=i.options.getString("grund")||"Kein Grund"; const m=await g.members.fetch(user.id).catch(()=>null); if(!m) return i.reply({content:"Nicht gefunden", ephemeral:true}); await m.kick(grund); await i.reply(`✅ ${user.tag} gekickt`); }
    if(i.commandName==="ban"){ const user=i.options.getUser("user"); const grund=i.options.getString("grund")||"Kein Grund"; await g.members.ban(user.id, {reason:grund}).catch(async()=>{ await g.bans.create(user.id, {reason:grund}); }); await i.reply(`✅ ${user.tag} gebannt`); }
    if(i.commandName==="lockdown"){ const modus=i.options.getString("modus"); for(const ch of g.channels.cache.values()){ if(ch.type!==ChannelType.GuildText) continue; if(ch.name.includes("team")||ch.name.includes("sicherheits-alarm")||ch.name.includes("bot-befehle")) continue; try{ if(modus==="an") await ch.permissionOverwrites.edit(g.roles.everyone, {SendMessages:false}); else await ch.permissionOverwrites.edit(g.roles.everyone, {SendMessages:null}); }catch{} } await i.reply(modus==="an"?"🔒 Lockdown an":"🔓 Lockdown aus"); }
    if(i.commandName==="security"){ const embed=new EmbedBuilder().setColor(COLORS.violet).setTitle("🛡️ Security").setDescription("Anti-Raid 8+/60s, Anti-Nuke, Spam, Werbung, Caps-Filter, Warn-Rollen 1-3, Kein Auto-Ban/Kick, Logs in #moderations-protokolle + #sicherheits-alarm."); await i.reply({embeds:[embed], ephemeral:true}); }
  }catch(e){ console.error(e); if(i.replied||i.deferred) await i.editReply("❌ Fehler").catch(()=>{}); else await i.reply({content:"❌ Fehler", ephemeral:true}).catch(()=>{}); }
});

client.login(process.env.DISCORD_TOKEN);
