// مجسّم خفيف لمكتبة discord.js لأغراض الفحص دون تثبيتها
const Module = require('module');
const chain = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : chain()), apply: () => chain() });
class Builder {
  constructor() {
    this.data = {};
    const self = this;
    const proxy = new Proxy(this, { get: (t, k, rcv) => {
      if (k in t) return t[k];
      if (typeof k === 'symbol' || k === 'then') return undefined;
      return (...a) => {
        const map = { setTitle: 'title', setDescription: 'description', setColor: 'color', setImage: 'image', setThumbnail: 'thumbnail', setCustomId: 'id', setLabel: 'label' };
        if (map[k]) self.data[map[k]] = a[0];
        if (k === 'addFields') self.data.fields = (self.data.fields || []).concat(a.flat());
        if (k === 'setFooter') self.data.footer = a[0];
        return rcv;
      };
    } });
    return proxy;
  }
}
const flags = new Proxy({}, { get: (t, k) => (typeof k === 'string' ? BigInt(k.length) : undefined) });
const mod = {
  EmbedBuilder: class extends Builder { constructor() { super(); this.isEmbed = true; } },
  AttachmentBuilder: class { constructor(p, o) { this.p = p; this.o = o; } },
  ActionRowBuilder: class extends Builder {}, ButtonBuilder: class extends Builder {}, StringSelectMenuBuilder: class extends Builder {},
  ModalBuilder: class extends Builder {}, TextInputBuilder: class extends Builder {},
  PermissionFlagsBits: flags,
  ChannelType: { GuildText: 0, GuildVoice: 2, GuildCategory: 4 },
  ButtonStyle: { Primary: 1, Secondary: 2, Success: 3, Danger: 4 }, TextInputStyle: { Short: 1, Paragraph: 2 },
  GatewayIntentBits: {}, Events: {}, ActivityType: {}, Client: class {},
};
const orig = Module._load;
Module._load = function (req, ...rest) { return req === 'discord.js' ? mod : orig.call(this, req, ...rest); };
