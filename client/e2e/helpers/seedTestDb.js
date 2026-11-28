import mongoose from '../../../server/node_modules/mongoose/index.js';
import Pattern from '../../../server/models/Pattern.js';
import Problem from '../../../server/models/Problem.js';
import AttemptLog from '../../../server/models/AttemptLog.js';
import DailyPlan from '../../../server/models/DailyPlan.js';
import WeeklySession from '../../../server/models/WeeklySession.js';
import DrillRound from '../../../server/models/DrillRound.js';

export const E2E_MONGO_URI = 'mongodb://127.0.0.1:27017/dsa_craft_test';

async function ensureConnected() {
  if (!E2E_MONGO_URI.endsWith('/dsa_craft_test')) {
    throw new Error('Refusing to touch non-test database in E2E tests.');
  }
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(E2E_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  }
}

export async function clearE2EDb() {
  await ensureConnected();
  await Promise.all([
    Pattern.deleteMany({}),
    Problem.deleteMany({}),
    AttemptLog.deleteMany({}),
    DailyPlan.deleteMany({}),
    WeeklySession.deleteMany({}),
    DrillRound.deleteMany({}),
  ]);
}

export async function disconnectE2EDb() {
  if (mongoose.connection.readyState === 1) {
    await clearE2EDb();
    await mongoose.disconnect();
  }
}

/**
 * Seeds a clean, predictable baseline dataset into dsa_craft_test:
 * - Overdue revision problem (Slot 1) with unlearned Monotonic Stack
 * - Live Gear 1 problem (Slot 2) with unlearned Stack Basics
 * - Backlog Gear 2 problem (Slot 3) with learned Prefix Sum
 * - Upcoming problem for Roadmap track filtering
 */
export async function seedBaselineData() {
  await clearE2EDb();

  const patterns = await Pattern.create([
    {
      name: 'Monotonic Stack',
      topic: 'Stack & Queue',
      learned: false,
      intuition: '',
      constraintSignals: '',
      javaTemplate: '',
      theoryLinks: [
        {
          title: 'Monotonic Stack Guide',
          url: 'https://www.scaler.com/topics/data-structures/stacks-in-data-structure',
        },
      ],
    },
    {
      name: 'Stack Basics',
      topic: 'Stack & Queue',
      learned: false,
      theoryLinks: [
        {
          title: 'Stack Data Structure Overview',
          url: 'https://www.programiz.com/dsa/stack',
        },
      ],
    },
    {
      name: 'Prefix Sum',
      topic: 'Arrays & Strings',
      learned: true,
      intuition: 'Maintain cumulative prefix counts in a HashMap.',
      constraintSignals: 'Subarray sum equals target K with negatives allowed.',
      javaTemplate: 'Map<Integer, Integer> map = new HashMap<>();',
      theoryLinks: [
        {
          title: 'Prefix Sum Array Theory',
          url: 'https://www.geeksforgeeks.org/prefix-sum-array',
        },
      ],
    },
    {
      name: 'Tree Traversals',
      topic: 'Trees',
      learned: false,
      theoryLinks: [],
    },
  ]);

  const yesterday = new Date(Date.now() - 86400000);
  const twoDaysAgo = new Date(Date.now() - 2 * 86400000);

  const problems = await Problem.create([
    {
      title: 'Daily Temperatures',
      url: 'https://leetcode.com/problems/daily-temperatures',
      platform: 'leetcode',
      topic: 'Stack & Queue',
      pattern: 'Monotonic Stack',
      gear: 2,
      track: 'live',
      status: 'learning',
      fsrs: {
        due: yesterday,
        stability: 1.5,
        difficulty: 5.0,
        reps: 1,
        lapses: 0,
        state: 2,
        last_review: twoDaysAgo,
      },
    },
    {
      title: 'Valid Parentheses',
      url: 'https://leetcode.com/problems/valid-parentheses',
      platform: 'leetcode',
      topic: 'Stack & Queue',
      pattern: 'Stack Basics',
      gear: 1,
      track: 'live',
      status: 'new',
    },
    {
      title: 'Subarray Sum Equals K',
      url: 'https://leetcode.com/problems/subarray-sum-equals-k',
      platform: 'leetcode',
      topic: 'Arrays & Strings',
      pattern: 'Prefix Sum',
      gear: 2,
      track: 'backlog',
      status: 'new',
    },
    {
      title: 'Binary Tree Level Order Traversal',
      url: 'https://leetcode.com/problems/binary-tree-level-order-traversal',
      platform: 'leetcode',
      topic: 'Trees',
      pattern: 'Tree Traversals',
      gear: 2,
      track: 'upcoming',
      status: 'new',
    },
  ]);

  return { patterns, problems };
}

/**
 * Seeds problems + logged attempts through the live test backend so FSRS,
 * AttemptLogs, and temp-dir Markdown blog files match end-to-end reality.
 */
export async function seedHistoryAndWeeklyData(apiRequest) {
  const { problems } = await seedBaselineData();
  const [dailyTemps, validParens, subarraySum, levelOrder] = problems;

  // Attempt 1: Hard + full mistake notes on Daily Temperatures
  const a1 = await apiRequest.post('http://127.0.0.1:5055/api/attempt', {
    data: {
      problemId: dailyTemps._id.toString(),
      timeTakenMinutes: 42,
      rating: 'Hard',
      guessedPattern: 'Sliding Window',
      whereStuck: 'Stored values instead of stack indices.',
      patternSignal: 'Find next warmer temperature to the right.',
      ruleToRemember: 'Store array indices on a decreasing monotonic stack.',
    },
  });
  if (!a1.ok()) throw new Error('Failed seeding attempt 1');

  // Attempt 2: Good on Valid Parentheses with rule note
  const a2 = await apiRequest.post('http://127.0.0.1:5055/api/attempt', {
    data: {
      problemId: validParens._id.toString(),
      timeTakenMinutes: 14,
      rating: 'Good',
      guessedPattern: 'Stack Basics',
      whereStuck: 'Forgot stack empty check before peek.',
      patternSignal: 'Nested matching bracket pairs.',
      ruleToRemember: 'Verify stack is non-empty before popping closing brackets.',
    },
  });
  if (!a2.ok()) throw new Error('Failed seeding attempt 2');

  // Attempt 3 & 4: Two Easy solves on Subarray Sum Equals K -> status 'mastered'
  for (const mins of [18, 9]) {
    const res = await apiRequest.post('http://127.0.0.1:5055/api/attempt', {
      data: {
        problemId: subarraySum._id.toString(),
        timeTakenMinutes: mins,
        rating: 'Easy',
        guessedPattern: 'Prefix Sum',
      },
    });
    if (!res.ok()) throw new Error('Failed seeding mastered attempt');
  }

  // Backdate Daily Temperatures' due date by 1 day in DB so "Due Now" filter has a live overdue row
  await Problem.findByIdAndUpdate(dailyTemps._id, {
    $set: { 'fsrs.due': new Date(Date.now() - 86400000) },
  });

  // Also ensure levelOrder stays untouched ('new') for Upcoming roadmap track
  return { dailyTemps, validParens, subarraySum, levelOrder };
}

/**
 * Seeds XSS payloads across Problem title, Pattern Playbook fields, and
 * Mistake Blog reflection fields to prove React escapes all untrusted strings.
 */
export async function seedXssTestData(apiRequest) {
  await clearE2EDb();

  const xssImg = '<img src=x onerror="window.__xssFired=true">';
  const xssScript = '<script>window.__xssFired=true</script>';

  const patternDoc = await Pattern.create({
    name: `Monotonic Stack ${xssImg}`,
    topic: 'Stack & Queue',
    learned: true,
    intuition: `Intuition ${xssImg} ${xssScript}`,
    constraintSignals: `Signal ${xssScript}`,
    javaTemplate: `// Template ${xssImg}\n<script>window.__xssFired=true</script>\nDeque<Integer> st = new ArrayDeque<>();`,
    theoryLinks: [
      {
        title: `Theory ${xssImg}`,
        url: 'https://example.com/safe-theory',
      },
    ],
  });

  const yesterday = new Date(Date.now() - 86400000);
  const problemDoc = await Problem.create({
    title: `XSS Trap ${xssImg} ${xssScript}`,
    url: 'https://leetcode.com/problems/daily-temperatures',
    platform: 'leetcode',
    topic: 'Stack & Queue',
    pattern: patternDoc.name,
    gear: 2,
    track: 'live',
    status: 'learning',
    fsrs: {
      due: yesterday,
      stability: 1.5,
      difficulty: 5.0,
      reps: 1,
      lapses: 0,
      state: 2,
      last_review: new Date(Date.now() - 2 * 86400000),
    },
  });

  const attemptRes = await apiRequest.post('http://127.0.0.1:5055/api/attempt', {
    data: {
      problemId: problemDoc._id.toString(),
      timeTakenMinutes: 40,
      rating: 'Hard',
      guessedPattern: 'Sliding Window',
      whereStuck: `Stuck on ${xssImg} and ${xssScript}`,
      patternSignal: `Signal ${xssImg}`,
      ruleToRemember: `Rule ${xssScript} ${xssImg}`,
    },
  });
  if (!attemptRes.ok()) throw new Error('Failed seeding XSS attempt log');

  // Force backdate attempt + due date to yesterday so problem shows in Today Slot 1 AND WeeklyReview
  const { attemptLog } = await attemptRes.json();
  await Promise.all([
    Problem.findByIdAndUpdate(problemDoc._id, {
      $set: { 'fsrs.due': yesterday },
    }),
    AttemptLog.findByIdAndUpdate(attemptLog._id, {
      $set: { attemptedAt: new Date(Date.now() - 3600000) },
    }),
  ]);

  return { patternDoc, problemDoc, attemptLog };
}

/**
 * Seeds a realistic 6-day UAT week (learned Java playbook templates, 3 mistake
 * blogs, and 2 weak Again/Hard struggles) so /weekly presents full 3-step work.
 */
export async function seedSevenDayUatData(apiRequest) {
  await clearE2EDb();

  await Pattern.create([
    {
      name: 'Monotonic Stack',
      topic: 'Stack & Queue',
      learned: true,
      intuition: 'Maintain strictly decreasing indices on a deque.',
      constraintSignals: 'Next greater / warmer / smaller element in O(n).',
      javaTemplate:
        'Deque<Integer> st = new ArrayDeque<>();\nfor (int i = 0; i < n; i++) {\n  while (!st.isEmpty() && nums[st.peek()] < nums[i]) st.pop();\n  st.push(i);\n}',
      theoryLinks: [
        {
          title: 'Monotonic Stack Playbook',
          url: 'https://www.scaler.com/topics/data-structures/stacks-in-data-structure',
        },
      ],
    },
    {
      name: 'Sliding Window',
      topic: 'Arrays & Strings',
      learned: true,
      intuition: 'Expand right pointer and shrink left until frequency invariant holds.',
      constraintSignals: 'Longest / shortest contiguous substring or subarray.',
      javaTemplate:
        'int left = 0;\nfor (int right = 0; right < s.length(); right++) {\n  // expand & shrink\n}',
    },
    {
      name: 'Prefix Sum',
      topic: 'Arrays & Strings',
      learned: true,
      intuition: 'Track running cumulative sums inside a HashMap.',
      constraintSignals: 'Exact subarray sum K with negatives.',
      javaTemplate: 'Map<Integer, Integer> prefix = new HashMap<>();',
    },
  ]);

  const problems = await Problem.create([
    {
      title: 'Daily Temperatures',
      url: 'https://leetcode.com/problems/daily-temperatures',
      platform: 'leetcode',
      topic: 'Stack & Queue',
      pattern: 'Monotonic Stack',
      gear: 2,
      track: 'live',
      status: 'new',
    },
    {
      title: 'Minimum Window Substring',
      url: 'https://leetcode.com/problems/minimum-window-substring',
      platform: 'leetcode',
      topic: 'Arrays & Strings',
      pattern: 'Sliding Window',
      gear: 2,
      track: 'backlog',
      status: 'new',
    },
    {
      title: 'Subarray Sum Equals K',
      url: 'https://leetcode.com/problems/subarray-sum-equals-k',
      platform: 'leetcode',
      topic: 'Arrays & Strings',
      pattern: 'Prefix Sum',
      gear: 2,
      track: 'backlog',
      status: 'new',
    },
  ]);

  const [dailyTemps, minWindow, subarraySum] = problems;

  const logPayloads = [
    {
      problemId: dailyTemps._id.toString(),
      timeTakenMinutes: 46,
      rating: 'Again',
      guessedPattern: 'Sliding Window',
      whereStuck: 'Pushed temperature values rather than array indices.',
      patternSignal: 'Days to wait until next warmer day.',
      ruleToRemember: 'Push indices on monotonic stack to compute wait distance.',
    },
    {
      problemId: minWindow._id.toString(),
      timeTakenMinutes: 39,
      rating: 'Hard',
      guessedPattern: 'Prefix Sum',
      whereStuck: 'Counted duplicate frequency updates wrong while shrinking left.',
      patternSignal: 'Shortest substring containing all target chars.',
      ruleToRemember: 'Only decrement matched count when frequency drops below target.',
    },
    {
      problemId: subarraySum._id.toString(),
      timeTakenMinutes: 17,
      rating: 'Easy',
      guessedPattern: 'Prefix Sum',
      whereStuck: 'Forgot prefix.put(0, 1) before iterating.',
      patternSignal: 'Subarray sums with negative integers allowed.',
      ruleToRemember: 'Seed prefix frequency map with prefix.put(0, 1).',
    },
  ];

  const createdLogs = [];
  for (const data of logPayloads) {
    const res = await apiRequest.post('http://127.0.0.1:5055/api/attempt', { data });
    if (!res.ok()) throw new Error('Failed seeding 7-day UAT attempt');
    const json = await res.json();
    createdLogs.push(json.attemptLog);
  }

  // Spread attemptedAt timestamps across Mon-Fri of this week so all stay inside 7d digest
  const offsetsHours = [96, 48, 24];
  await Promise.all(
    createdLogs.map((log, i) =>
      AttemptLog.findByIdAndUpdate(log._id, {
        $set: { attemptedAt: new Date(Date.now() - offsetsHours[i] * 3600000) },
      })
    )
  );

  return { problems, createdLogs };
}
