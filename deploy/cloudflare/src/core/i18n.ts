// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Strings of the demo pages served by the Worker (Open Question 8: the en, ru and
 * zh-CN catalogs, language chosen by Accept-Language, English as the fallback;
 * the Figma frames are the English variant).
 */
export type WorkerLang = 'en' | 'ru' | 'zh-CN';

export const WORKER_LANGS: WorkerLang[] = ['en', 'ru', 'zh-CN'];

export const workerCatalogs: Record<WorkerLang, Record<string, string>> = {
  en: {
    'demo.topbar.product': 'LINKED-WORKSPACE',
    'demo.topbar.badge': 'Public demo',
    'demo.topbar.source': 'Source code',
    'demo.start.title': 'Try linked-workspace in your browser',
    'demo.start.body': 'Start a temporary session of the full editor. Everything you draw is yours alone and is removed when the session ends.',
    'demo.start.button': 'Start demo',
    'demo.start.note': 'Demo data is temporary and may be removed at any time. Do not enter real secrets.',
    'demo.start.checkFailed': 'We could not verify your browser. Try again.',
    'demo.start.tryAgain': 'Try again',
    'demo.status.starting.title': 'Starting your demo',
    'demo.status.starting.body': 'Preparing a private workspace for you. A cold start can take a little while.',
    'demo.status.starting.hint': 'This page reloads automatically',
    'demo.status.starting.action': 'Reload now',
    'demo.status.ended.title': 'Your session has ended',
    'demo.status.ended.body': 'Your demo workspace and its data are gone. Start a new session to keep exploring.',
    'demo.status.ended.hint': 'Sessions end when idle or at the maximum length',
    'demo.status.ended.action': 'Start a new session',
    'demo.status.full.title': 'The demo is full right now',
    'demo.status.full.body': 'All demo places are in use. Please try again in a few minutes.',
    'demo.status.full.hint': 'Try again in about {minutes} minutes',
    'demo.status.full.action': 'Try again',
    'demo.status.tooMany.title': 'Too many starts from your address',
    'demo.status.tooMany.body': 'Please wait a while before you start another session. Other visitors are not affected.',
    'demo.status.tooMany.hint': 'Try again later',
    'demo.status.tooMany.action': 'Back to start',
    'demo.status.paused.title': 'The demo is paused until next month',
    'demo.status.paused.body': 'The monthly usage budget of the demo is used up. Running sessions end as usual, and new sessions can start next month.',
    'demo.status.paused.hint': 'Check back next month',
    'demo.status.paused.action': 'View source code',
    'demo.status.notConfigured.title': 'The demo is not configured',
    'demo.status.notConfigured.body': 'This demo server is missing required settings, so it cannot start sessions yet.',
    'demo.status.notConfigured.hint': 'Operator: set the check secret and the signing secret',
    'demo.status.notConfigured.action': 'View source code',
    'demo.footer.tag': 'PUBLIC DEMO',
    'demo.footer.data': 'data is temporary, shown only to you',
    'demo.footer.licence': 'AGPL-3.0-only',
    'demo.footer.source': 'Source code',
  },
  ru: {
    'demo.topbar.product': 'LINKED-WORKSPACE',
    'demo.topbar.badge': 'Публичное демо',
    'demo.topbar.source': 'Исходный код',
    'demo.start.title': 'Попробуйте linked-workspace в браузере',
    'demo.start.body': 'Начните временную сессию полного редактора. Всё, что вы нарисуете, принадлежит только вам и удаляется, когда сессия заканчивается.',
    'demo.start.button': 'Запустить демо',
    'demo.start.note': 'Данные демо временны и могут быть удалены в любой момент. Не вводите настоящие секреты.',
    'demo.start.checkFailed': 'Не удалось подтвердить ваш браузер. Попробуйте ещё раз.',
    'demo.start.tryAgain': 'Попробовать снова',
    'demo.status.starting.title': 'Запускаем ваше демо',
    'demo.status.starting.body': 'Готовим для вас отдельное рабочее пространство. Холодный запуск может занять немного времени.',
    'demo.status.starting.hint': 'Эта страница обновляется автоматически',
    'demo.status.starting.action': 'Обновить сейчас',
    'demo.status.ended.title': 'Ваша сессия завершена',
    'demo.status.ended.body': 'Ваше демо-пространство и его данные удалены. Начните новую сессию, чтобы продолжить.',
    'demo.status.ended.hint': 'Сессии заканчиваются при простое или по достижении максимальной длительности',
    'demo.status.ended.action': 'Начать новую сессию',
    'demo.status.full.title': 'Сейчас демо заполнено',
    'demo.status.full.body': 'Все места демо заняты. Пожалуйста, попробуйте через несколько минут.',
    'demo.status.full.hint': 'Попробуйте снова примерно через {minutes} мин',
    'demo.status.full.action': 'Попробовать снова',
    'demo.status.tooMany.title': 'Слишком много запусков с вашего адреса',
    'demo.status.tooMany.body': 'Пожалуйста, подождите немного, прежде чем запускать ещё одну сессию. На других посетителей это не влияет.',
    'demo.status.tooMany.hint': 'Попробуйте позже',
    'demo.status.tooMany.action': 'Назад к началу',
    'demo.status.paused.title': 'Демо приостановлено до следующего месяца',
    'demo.status.paused.body': 'Месячный бюджет демо исчерпан. Запущенные сессии завершатся как обычно, а новые можно будет начать в следующем месяце.',
    'demo.status.paused.hint': 'Загляните в следующем месяце',
    'demo.status.paused.action': 'Смотреть исходный код',
    'demo.status.notConfigured.title': 'Демо не настроено',
    'demo.status.notConfigured.body': 'На этом сервере демо не хватает обязательных настроек, поэтому сессии пока не запускаются.',
    'demo.status.notConfigured.hint': 'Оператору: задайте секрет проверки и секрет подписи',
    'demo.status.notConfigured.action': 'Смотреть исходный код',
    'demo.footer.tag': 'ПУБЛИЧНОЕ ДЕМО',
    'demo.footer.data': 'данные временны и видны только вам',
    'demo.footer.licence': 'AGPL-3.0-only',
    'demo.footer.source': 'Исходный код',
  },
  'zh-CN': {
    'demo.topbar.product': 'LINKED-WORKSPACE',
    'demo.topbar.badge': '公开演示',
    'demo.topbar.source': '源代码',
    'demo.start.title': '在浏览器中试用 linked-workspace',
    'demo.start.body': '开始一个完整编辑器的临时会话。您绘制的所有内容都只属于您，并在会话结束时被移除。',
    'demo.start.button': '开始演示',
    'demo.start.note': '演示数据为临时数据，可能随时被移除。请勿输入真实的密钥。',
    'demo.start.checkFailed': '我们无法验证您的浏览器。请重试。',
    'demo.start.tryAgain': '重试',
    'demo.status.starting.title': '正在启动您的演示',
    'demo.status.starting.body': '正在为您准备独立的工作区。冷启动可能需要一些时间。',
    'demo.status.starting.hint': '此页面会自动刷新',
    'demo.status.starting.action': '立即刷新',
    'demo.status.ended.title': '您的会话已结束',
    'demo.status.ended.body': '您的演示工作区及其数据已被删除。开始新会话以继续探索。',
    'demo.status.ended.hint': '会话在闲置或达到最长时长后结束',
    'demo.status.ended.action': '开始新会话',
    'demo.status.full.title': '演示当前已满',
    'demo.status.full.body': '所有演示名额都已被占用。请几分钟后再试。',
    'demo.status.full.hint': '约 {minutes} 分钟后再试',
    'demo.status.full.action': '重试',
    'demo.status.tooMany.title': '来自您地址的启动次数过多',
    'demo.status.tooMany.body': '请稍等片刻再开始另一个会话。其他访客不受影响。',
    'demo.status.tooMany.hint': '请稍后再试',
    'demo.status.tooMany.action': '返回开始页',
    'demo.status.paused.title': '演示暂停至下月',
    'demo.status.paused.body': '演示的月度用量预算已用完。正在运行的会话会照常结束，新会话可在下月开始。',
    'demo.status.paused.hint': '下月再来看看',
    'demo.status.paused.action': '查看源代码',
    'demo.status.notConfigured.title': '演示尚未配置',
    'demo.status.notConfigured.body': '此演示服务器缺少必需的设置，因此目前无法启动会话。',
    'demo.status.notConfigured.hint': '运维人员：请设置验证密钥和签名密钥',
    'demo.status.notConfigured.action': '查看源代码',
    'demo.footer.tag': '公开演示',
    'demo.footer.data': '数据为临时数据，仅对您可见',
    'demo.footer.licence': 'AGPL-3.0-only',
    'demo.footer.source': '源代码',
  },
};

export function pickLang(acceptLanguage: string | null): WorkerLang {
  if (!acceptLanguage) return 'en';
  const tags = acceptLanguage
    .split(',')
    .map((part) => part.trim().split(';')[0]!.trim().toLowerCase())
    .filter(Boolean);
  for (const tag of tags) {
    if (tag === 'en' || tag.startsWith('en-')) return 'en';
    if (tag === 'ru' || tag.startsWith('ru-')) return 'ru';
    if (tag === 'zh' || tag.startsWith('zh-')) return 'zh-CN';
  }
  return 'en';
}

export function wt(catalog: Record<string, string>, key: string, vars?: Record<string, string | number>): string {
  let s = catalog[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  }
  return s;
}
