import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ContainerBuilder,
  MessageFlags,
  RoleSelectMenuBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  UserSelectMenuBuilder,
} from 'discord.js';

export const V2_FLAGS = MessageFlags.IsComponentsV2;

export function text(content) {
  return new TextDisplayBuilder().setContent(content);
}

export function separator(spacing = SeparatorSpacingSize.Small, divider = true) {
  return new SeparatorBuilder().setDivider(divider).setSpacing(spacing);
}

export function container(accentColor = 0x5865f2) {
  return new ContainerBuilder().setAccentColor(accentColor);
}

export function button({ customId, label, style = ButtonStyle.Primary, disabled = false, emoji }) {
  const btn = new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);
  if (emoji) btn.setEmoji(emoji);
  return btn;
}

export function actionRow(...components) {
  return new ActionRowBuilder().addComponents(...components);
}

export function stringSelect({ customId, placeholder, options, minValues = 1, maxValues = 1 }) {
  return new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setMinValues(minValues)
    .setMaxValues(maxValues)
    .addOptions(options);
}

export function userSelect({ customId, placeholder, minValues = 1, maxValues = 1 }) {
  return new UserSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setMinValues(minValues)
    .setMaxValues(maxValues);
}

export function roleSelect({ customId, placeholder, minValues = 1, maxValues = 1 }) {
  return new RoleSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setMinValues(minValues)
    .setMaxValues(maxValues);
}

export function channelSelect({ customId, placeholder, channelTypes, minValues = 1, maxValues = 1 }) {
  const menu = new ChannelSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setMinValues(minValues)
    .setMaxValues(maxValues);
  if (channelTypes?.length) menu.setChannelTypes(channelTypes);
  return menu;
}

export function v2Payload(components, extras = {}) {
  return {
    components: Array.isArray(components) ? components : [components],
    flags: V2_FLAGS,
    ...extras,
  };
}

export function sectionWithButton(textParts, btn) {
  return new SectionBuilder()
    .addTextDisplayComponents(...textParts)
    .setButtonAccessory(btn);
}
