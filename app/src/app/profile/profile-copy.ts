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
  /** Wide web badges card: the earned emblems, the latest few, and the link to the full list. */
  allBadges: translate('All badges', 'كل الأوسمة'),
  earnedTitle: translate('Earned', 'المكتسبة'),
  latestTitle: translate('Latest', 'الأحدث'),
  justNow: translate('just now', 'الآن'),
};
