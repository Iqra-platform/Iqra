import { translate } from '../core/app-language';

/** Copy for the Profile hub. */
export const PROFILE_COPY = {
  settings: translate('Settings', 'الإعدادات'),
  allStats: translate('All stats', 'كل الإحصاءات'),
  nextGoal: translate('Next goal', 'الهدف التالي'),
  setGoal: translate('Set a goal', 'حدّد هدفًا'),
  goalReached: translate('Goal reached', 'تحقق الهدف'),
  badges: translate('Badges', 'الأوسمة'),
  badgesBody: translate('Earn badges for what you read, how you study and how you keep going.', 'اكسب أوسمة على ما تقرأ، وكيف تدرس، وكيف تواظب.'),
  earned: (n: number) => translate(`${n} earned`, `${n} مكتسب`),
};
