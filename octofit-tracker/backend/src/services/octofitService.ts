import { Activity, Team, User, Workout } from '../models/index.js';

const objectIdPattern = /^[\da-f]{24}$/i;

function clientError(message: string, status = 400) {
  return Object.assign(new Error(message), { status });
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw clientError('Activity must be an object');
  }

  const { userId, teamId, type, minutes } = input as Record<string, unknown>;
  if (typeof userId !== 'string' || !objectIdPattern.test(userId)) {
    throw clientError('A valid userId is required');
  }
  if (typeof teamId !== 'string' || !objectIdPattern.test(teamId)) {
    throw clientError('A valid teamId is required');
  }
  if (typeof type !== 'string' || type.trim().length === 0) {
    throw clientError('A non-empty activity type is required');
  }
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    throw clientError('Minutes must be a positive number');
  }

  const [userExists, teamExists] = await Promise.all([
    User.exists({ _id: userId }),
    Team.exists({ _id: teamId }),
  ]);
  if (!userExists || !teamExists) {
    throw clientError('The referenced user or team does not exist', 404);
  }

  return Activity.create({
    user: userId,
    team: teamId,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw clientError('Team must be an object');
  }

  const { name, mascot, members } = input as Record<string, unknown>;
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw clientError('A non-empty team name is required');
  }
  if (typeof mascot !== 'string' || mascot.trim().length === 0) {
    throw clientError('A non-empty team mascot is required');
  }
  if (members !== undefined && !Array.isArray(members)) {
    throw clientError('Team members must be an array of user IDs');
  }

  const memberIds = (members ?? []) as unknown[];
  if (!memberIds.every((memberId) => typeof memberId === 'string' && objectIdPattern.test(memberId))) {
    throw clientError('Team members must be valid user IDs');
  }

  const uniqueMemberIds = [...new Set(memberIds as string[])];
  if (uniqueMemberIds.length > 0) {
    const existingUsers = await User.countDocuments({ _id: { $in: uniqueMemberIds } });
    if (existingUsers !== uniqueMemberIds.length) {
      throw clientError('One or more referenced users do not exist', 404);
    }
  }

  return Team.create({
    name: name.trim(),
    mascot: mascot.trim(),
    members: uniqueMemberIds,
  });
}

export async function getLeaderboard() {
  const activities = await Activity.find().select('team points').lean();
  const pointsByTeam = new Map<string, number>();
  for (const activity of activities) {
    const teamId = activity.team.toString();
    pointsByTeam.set(teamId, (pointsByTeam.get(teamId) ?? 0) + activity.points);
  }

  const totals = [...pointsByTeam.entries()];
  const teams = await Team.find({ _id: { $in: totals.map(([teamId]) => teamId) } })
    .select('name')
    .lean();
  const namesByTeamId = new Map(teams.map((team) => [team._id.toString(), team.name]));

  return totals
    .flatMap(([teamId, totalPoints]) => {
      const teamName = namesByTeamId.get(teamId);
      return teamName === undefined ? [] : [{ teamName, totalPoints }];
    })
    .sort((left, right) => right.totalPoints - left.totalPoints || left.teamName.localeCompare(right.teamName))
    .map((team, index) => ({ ...team, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail }).lean();
  if (!user) {
    throw clientError('User not found', 404);
  }

  const [activities, workouts] = await Promise.all([
    Activity.find({ user: user._id }).select('type occurredAt').sort({ occurredAt: -1 }).lean(),
    Workout.find().lean(),
  ]);
  const focusByActivityType: Record<string, string> = {
    run: 'endurance',
    running: 'endurance',
    walk: 'endurance',
    walking: 'endurance',
    cycle: 'endurance',
    cycling: 'endurance',
  };
  const activityFocuses = new Set(
    activities.map(({ type }) => focusByActivityType[type.toLowerCase()] ?? type.toLowerCase()),
  );
  const goal = user.fitnessGoal.trim().toLowerCase();
  const latestActivityType = activities[0]?.type;

  return workouts
    .map((workout) => {
      const focus = workout.focus.trim().toLowerCase();
      const matchesGoal = focus === goal;
      const matchesActivity = activityFocuses.has(focus);
      const reasons = [
        matchesActivity && latestActivityType ? `Matches your ${latestActivityType} activity` : '',
        matchesGoal ? `supports your ${user.fitnessGoal} goal` : '',
      ].filter(Boolean);
      return {
        ...workout,
        reason: reasons.length > 0 ? reasons.join(' and ') : 'Recommended workout',
        score: Number(matchesGoal) * 2 + Number(matchesActivity),
      };
    })
    .sort((left, right) => right.score - left.score || (left.title ?? '').localeCompare(right.title ?? ''))
    .map(({ score: _score, ...workout }) => workout);
}

export { User };
