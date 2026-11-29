export const DEFAULT_TICKET_PANEL = {
  title: '문의하기',
  description: '아래에서 종류를 고르면 문의 방이 열립니다.',
  buttonLabel: '티켓 열기',
};

export const DEFAULT_TICKET_CATEGORIES = [
  { emoji: '💬', name: '일반문의', description: '그 외 궁금한 점', sortOrder: 0 },
  { emoji: '🛒', name: '구매문의', description: '상품 구매와 결제 문의', sortOrder: 1 },
  { emoji: '💳', name: '충전문의', description: '충전과 잔액 문의', sortOrder: 2 },
  { emoji: '🐛', name: '버그문의', description: '오류와 버그 제보', sortOrder: 3 },
];

export async function seedTicketDefaults(db, guildId) {
  const panel = await db.ticketPanel.findFirst({ where: { guildId } });
  if (!panel) {
    await db.ticketPanel.create({
      data: { guildId, ...DEFAULT_TICKET_PANEL },
    });
  }
  const count = await db.ticketCategory.count({ where: { guildId } });
  if (count > 0) return;
  await db.ticketCategory.createMany({
    data: DEFAULT_TICKET_CATEGORIES.map((row) => ({ guildId, ...row })),
  });
}
