import { Client, GatewayIntentBits, Partials, EmbedBuilder, SlashCommandBuilder, PermissionsBitField, REST, Routes, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType } from 'discord.js';
import Database from 'better-sqlite3';
import dotenv from 'dotenv';
dotenv.config();

// --- WEBSERVER FÜR RENDER (damit er nicht meckert "No open ports") ---
import http from 'http';
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('NEBULA is online');
});
server.listen(process.env.PORT || 3000, () => {
  console.log('Webserver laeuft auf Port', process.env.PORT || 3000);
});
// --- ENDE WEBSERVER ---

const COLORS = { violet: 0x8B5CF6, dark: 0x0B0B10, green: 0x22C55E, red: 0xEF4444, yellow: 0xF59E0B };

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
const verifEmbed = ()=> new EmbedBuilder().setColor(COLORS.violet).setTitle("✦ Verifizierung").setDescription("**YOUR SPACE. YOUR PEOPLE.**\n\nKlicke auf **Verifizieren** unten.\nDu bekommst **Member** und alle Channels.").setTimestamp();

const commands = [
  new SlashCommandBuilder().setName("setup").setDescription("Richte NEBULA ein").setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder().setName("verify-info").setDescription("Erklärt Verifizierung"),
  new SlashCommandBuilder().setName("rollen").setDescription("Interessenrollen"),
  new SlashCommandBuilder().setName("hilfe").setDescription("Hilfe"),
  new SlashCommandBuilder().setName("serverinfo").setDescription("Serverinfos"),
  new SlashCommandBuilder().setName("frage").setDescription("Tagesfrage").addStringOption(o=>o.setName("text").setDescription("Deine Frage").setRequired(true)),
  new SlashCommandBuilder().setName("umfrage").setDescription("Umfrage").addStringOption(o=>o.setName("frage").setDescription("Deine Frage").setRequired(true)).addStringOption(o=>o.setName("optionen").setDescription("Mit , getrennt").setRequired(true)),
  new SlashCommandBuilder().setName("event").setDescription("Event").addStringOption(o=>o.setName("titel").setDescription("Titel").setRequired(true)).addStringOption(o=>o.setName("wann").setDescription("Wann?").setRequired(true)).addStringOption(o=>o.setName("beschreibung").setDescription("Beschreibung").setRequired(false)),
  new SlashCommandBuilder().setName("melden").setDescription("Melden").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund").setRequired(true)),
  new SlashCommandBuilder().setName("warn").setDescription("Warn vergeben").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("unwarn").setDescription("Alle Warns + Warn-Rollen entfernen").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("timeout").setDescription("Timeout").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addIntegerOption(o=>o.setName("minuten").setDescription("Minuten").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
  new SlashCommandBuilder().setName("kick").setDescription("Kick").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.KickMembers),
  new SlashCommandBuilder().setName("ban").setDescription("Ban").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("grund").setDescription("Grund")).setDefaultMemberPermissions(PermissionsBitField.Flags.BanMembers),
  new SlashCommandBuilder().setName("lockdown").setDescription("Lockdown an/aus").addStringOption(o=>o.setName("modus").setDescription("an oder aus").setRequired(true).addChoices({name:"an",value:"an"},{name:"aus",value:"aus"})).setDefaultMemberPermissions(PermissionsBitField.Flags.ManageChannels),
  new SlashCommandBuilder().setName("security").setDescription("Security Status").setDefaultMemberPermissions(PermissionsBitField.Flags.ManageGuild),
].map(c=>c.toJSON());

if(process.argv.includes("--deploy")){ const rest=new REST({version:"10"}).setToken(process.env.DISCORD_TOKEN); await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), {body: commands}); console.log("✅ Commands deployed"); process.exit(0); }

async function postParallel(guild){ const ch=guild.channels.cache.find(c=>c.name==="paralleluniversum"); if(!ch) return; const p=PARALLEL_PROMPTS[Math.floor(Math.random()*PARALLEL_PROMPTS.length)]; const e=new EmbedBuilder().setColor(COLORS.violet).setTitle("🌌 Paralleluniversum – Tagesgedanke").setDescription(`**${p}**\n\nDeine Theorie? Dein Szenario? Kein richtig oder falsch – nur dein Space.`).setFooter({text:"NEBULA • Reagiere mit 💭"}); await ch.send({embeds:[e]}).catch(()=>{}); }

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
});

client.on('guildMemberAdd', async (member)=>{
  const count = trackJoin();
  if(isRaid()){
    const logCh = member.guild.channels.cache.find(c=>c.name==="logs" || c.name==="mod-logs");
    if(logCh) logCh.send({embeds:[nebulaEmbed({color:COLORS.red, title:"🚨 RAID ALARM", desc:`Viele Joins in kurzer Zeit: ${count} in 60s. Verifizierung ist aktiv.`})]}).catch(()=>{});
  }
});

client.on('messageCreate', async (msg)=>{
  if(msg.author.bot || !msg.guild) return;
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
        verifying.add(interaction.user.id);
        setTimeout(()=>verifying.delete(interaction.user.id), 10000);
        const member = await interaction.guild.members.fetch(interaction.user.id).catch(()=>null);
        if(!member) return interaction.reply({content:"Nicht gefunden.", ephemeral:true});
        let role = interaction.guild.roles.cache.find(r=>r.name.toLowerCase()==="member");
        if(!role) role = await interaction.guild.roles.create({name:"Member", color: COLORS.violet, reason:"NEBULA Setup"}).catch(()=>null);
        if(role) await member.roles.add(role).catch(()=>{});
        db.prepare("INSERT OR REPLACE INTO verifications(user_id, verified_at, guild_id) VALUES(?,?,?)").run(interaction.user.id, Date.now(), interaction.guild.id);
        return interaction.reply({content:"✅ Verifiziert! Willkommen bei NEBULA. YOUR SPACE. YOUR PEOPLE.", ephemeral:true});
      }
      if(interaction.customId.startsWith('role_')){
        const roleName = interaction.customId.replace('role_','');
        const member = await interaction.guild.members.fetch(interaction.user.id).catch(()=>null);
        const role = interaction.guild.roles.cache.find(r=>r.name===roleName);
        if(!member || !role) return interaction.reply({content:"Rolle nicht gefunden.", ephemeral:true});
        if(member.roles.cache.has(role.id)){ await member.roles.remove(role); return interaction.reply({content:`❌ Rolle **${roleName}** entfernt.`, ephemeral:true}); }
        else { await member.roles.add(role); return interaction.reply({content:`✅ Rolle **${roleName}** bekommen.`, ephemeral:true}); }
      }
      return;
    }
    if(!interaction.isChatInputCommand()) return;
    const { commandName } = interaction;
    const guild = interaction.guild;

    if(commandName === 'setup'){
      await interaction.deferReply({ephemeral:true});
      const cats = {};
      const mkCat = async (name)=>{ let c = guild.channels.cache.find(x=>x.name===name && x.type===ChannelType.GuildCategory); if(!c) c = await guild.channels.create({name, type: ChannelType.GuildCategory}); return c; };
      const infoCat = await mkCat("✦ INFO");
      const mainCat = await mkCat("💬 MAIN");
      const funCat = await mkCat("🎮 FUN");
      const mkCh = async (name, cat, topic)=>{ let ch = guild.channels.cache.find(x=>x.name===name); if(!ch) ch = await guild.channels.create({name, type: ChannelType.GuildText, parent: cat.id, topic}); return ch; };
      const verifyCh = await mkCh("verifizierung", infoCat.id, "Verifiziere dich hier");
      await mkCh("regeln", infoCat.id, "Regeln");
      await mkCh("ankündigungen", infoCat.id, "Ankündigungen");
      await mkCh("allgemein", mainCat.id, "Allgemein");
      await mkCh("paralleluniversum", funCat.id, "Tagesgedanken");
      await mkCh("memes", funCat.id, "Memes");
      const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('verify').setLabel('Verifizieren').setStyle(ButtonStyle.Success).setEmoji('✦'));
      await verifyCh.send({embeds:[verifEmbed()], components:[row]}).catch(()=>{});
      await interaction.editReply("✅ Setup fertig! Channels + Verifizierung erstellt.");
    }
    else if(commandName === 'verify-info'){ await interaction.reply({embeds:[verifEmbed()], ephemeral:true}); }
    else if(commandName === 'rollen'){
      const names = ["Gaming","Musik","Anime","Sport","Coding","Art"];
      for(const n of names){ if(!guild.roles.cache.find(r=>r.name===n)) await guild.roles.create({name:n, color: COLORS.violet}).catch(()=>{}); }
      const rows = [];
      for(let i=0;i<names.length;i+=5){
        const row = new ActionRowBuilder();
        names.slice(i,i+5).forEach(n=>row.addComponents(new ButtonBuilder().setCustomId('role_'+n).setLabel(n).setStyle(ButtonStyle.Primary)));
        rows.push(row);
      }
      await interaction.reply({embeds:[nebulaEmbed({title:"🎭 Interessenrollen", desc:"Klick um Rollen an/aus zu machen."})], components:rows, ephemeral:true});
    }
    else if(commandName === 'hilfe'){ await interaction.reply({embeds:[nebulaEmbed({title:"✦ NEBULA Hilfe", desc:"**/setup** - Server einrichten\n**/rollen** - Rollen wählen\n**/serverinfo** - Infos\n**/frage** - Frage stellen\n**/umfrage** - Umfrage\n**/event** - Event\n**/melden** - User melden\n**/security** - Security Status"})], ephemeral:true}); }
    else if(commandName === 'serverinfo'){ await interaction.reply({embeds:[nebulaEmbed({title:`✦ ${guild.name}`, desc:`**Member:** ${guild.memberCount}\n**Erstellt:** <t:${Math.floor(guild.createdTimestamp/1000)}:D>\n**Owner:** <@${guild.ownerId}>`})]}); }
    else if(commandName === 'frage'){ const text = interaction.options.getString('text'); await interaction.reply({embeds:[nebulaEmbed({title:"❓ Frage", desc:`**${text}**\n\nVon ${interaction.user}`})]}); }
    else if(commandName === 'umfrage'){
      const frage = interaction.options.getString('frage'); const opts = interaction.options.getString('optionen').split(',').map(s=>s.trim()).filter(Boolean).slice(0,5);
      await interaction.reply({embeds:[nebulaEmbed({title:`📊 ${frage}`, desc: opts.map((o,i)=>`${["1️⃣","2️⃣","3️⃣","4️⃣","5️⃣"][i]} ${o}`).join("\n")})]});
      const m = await interaction.fetchReply(); const emojis = ["1️⃣","2️⃣","3️⃣","4️⃣","5️⃣"].slice(0, opts.length); for(const e of emojis) await m.react(e).catch(()=>{});
    }
    else if(commandName === 'event'){ const t = interaction.options.getString('titel'); const w = interaction.options.getString('wann'); const d = interaction.options.getString('beschreibung') || "Kein Text"; await interaction.reply({embeds:[nebulaEmbed({title:`📅 Event: ${t}`, desc:`**Wann:** ${w}\n**Was:** ${d}\n\nVon ${interaction.user}`})]}); }
    else if(commandName === 'melden'){ const u = interaction.options.getUser('user'); const g = interaction.options.getString('grund'); await interaction.reply({content:`✅ Danke, ${u} wurde gemeldet. Ein Mod schaut sich das an.`, ephemeral:true}); const logCh = guild.channels.cache.find(c=>c.name==="logs"); if(logCh) logCh.send({embeds:[nebulaEmbed({color:COLORS.red, title:"🚨 Meldung", desc:`**Von:** ${interaction.user}\n**Gegen:** ${u}\n**Grund:** ${g}`})]}).catch(()=>{}); }
    else if(commandName === 'warn'){ const u = interaction.options.getUser('user'); const g = interaction.options.getString('grund'); db.prepare("INSERT INTO warnings(user_id, mod_id, reason, created_at) VALUES(?,?,?,?)").run(u.id, interaction.user.id, g, Date.now()); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.yellow, title:"⚠️ Warn", desc:`${u} wurde verwarnt.\n**Grund:** ${g}`})]}); }
    else if(commandName === 'unwarn'){ const u = interaction.options.getUser('user'); db.prepare("DELETE FROM warnings WHERE user_id=?").run(u.id); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.green, title:"✅ Unwarn", desc:`Alle Warns von ${u} entfernt.`})]}); }
    else if(commandName === 'timeout'){ const u = interaction.options.getUser('user'); const min = interaction.options.getInteger('minuten'); const g = interaction.options.getString('grund') || "Kein Grund"; const m = await guild.members.fetch(u.id).catch(()=>null); if(m) await m.timeout(min*60*1000, g).catch(()=>{}); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.yellow, title:"⏱️ Timeout", desc:`${u} für ${min} Minuten.\n**Grund:** ${g}`})]}); }
    else if(commandName === 'kick'){ const u = interaction.options.getUser('user'); const g = interaction.options.getString('grund') || "Kein Grund"; const m = await guild.members.fetch(u.id).catch(()=>null); if(m) await m.kick(g).catch(()=>{}); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.red, title:"👢 Kick", desc:`${u} gekickt.\n**Grund:** ${g}`})]}); }
    else if(commandName === 'ban'){ const u = interaction.options.getUser('user'); const g = interaction.options.getString('grund') || "Kein Grund"; await guild.members.ban(u.id, {reason:g}).catch(()=>{}); await interaction.reply({embeds:[nebulaEmbed({color:COLORS.red, title:"🔨 Ban", desc:`${u} gebannt.\n**Grund:** ${g}`})]}); }
    else if(commandName === 'lockdown'){ const modus = interaction.options.getString('modus'); for(const ch of guild.channels.cache.values()){ if(ch.isTextBased() && ch.manageable){ await ch.permissionOverwrites.edit(guild.roles.everyone, {SendMessages: modus==="an" ? false : null}).catch(()=>{}); } } await interaction.reply({embeds:[nebulaEmbed({title: modus==="an" ? "🔒 Lockdown AN" : "🔓 Lockdown AUS", desc: modus==="an" ? "Niemand kann mehr schreiben." : "Alle können wieder schreiben."})]}); }
    else if(commandName === 'security'){ const warns = db.prepare("SELECT COUNT(*) as c FROM warnings").get().c; await interaction.reply({embeds:[nebulaEmbed({title:"🛡️ Security Status", desc:`**Joins letzte Minute:** ${joins.length}\n**Raid aktiv:** ${isRaid() ? "JA 🚨" : "Nein ✅"}\n**Warns gesamt:** ${warns}\n**Spam-Schutz:** An ✅\n**Wortfilter:** An ✅`})], ephemeral:true}); }
  }catch(e){ console.error(e); if(interaction && !interaction.replied) await interaction.reply({content:"Fehler: "+e.message, ephemeral:true}).catch(()=>{}); }
});

client.login(process.env.DISCORD_TOKEN);
