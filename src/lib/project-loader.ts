import { asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, getOrCreateSettings } from "@/db";
import {
  designScreens,
  designSpecs,
  designVersions,
  messages,
  prdVersions,
  projectFlows,
  projects,
  tasks,
} from "@/db/schema";
import {
  serializeDesignScreen,
  serializeDesignSpec,
  serializeMessage,
  serializePrdVersion,
  serializeProject,
  serializeProjectFlow,
  serializeSettings,
  serializeTask,
} from "@/lib/serializers";

export function loadProjectBundle(projectId: string) {
  const db = getDb();
  const projectRow = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!projectRow) {
    return null;
  }

  const messageRows = db
    .select()
    .from(messages)
    .where(eq(messages.projectId, projectId))
    .orderBy(asc(messages.createdAt))
    .all();

  const prdRows = db
    .select()
    .from(prdVersions)
    .where(eq(prdVersions.projectId, projectId))
    .orderBy(desc(prdVersions.versionNumber))
    .all();

  const taskRows = db
    .select()
    .from(tasks)
    .where(eq(tasks.projectId, projectId))
    .orderBy(asc(tasks.phaseNumber), asc(tasks.orderIndex))
    .all();

  const screenRows = db
    .select()
    .from(designScreens)
    .where(eq(designScreens.projectId, projectId))
    .orderBy(asc(designScreens.orderIndex))
    .all();

  const flowRows = db
    .select()
    .from(projectFlows)
    .where(eq(projectFlows.projectId, projectId))
    .orderBy(desc(projectFlows.versionNumber))
    .all();

  const designSpecRows = db
    .select()
    .from(designSpecs)
    .where(eq(designSpecs.projectId, projectId))
    .orderBy(desc(designSpecs.versionNumber))
    .all();

  const screenIds = screenRows.map((s) => s.id);
  const versionRows =
    screenIds.length > 0
      ? db
          .select()
          .from(designVersions)
          .where(inArray(designVersions.screenId, screenIds))
          .orderBy(desc(designVersions.versionNumber))
          .all()
      : [];

  const versionsByScreen = new Map<string, typeof versionRows>();
  for (const v of versionRows) {
    const arr = versionsByScreen.get(v.screenId) || [];
    arr.push(v);
    versionsByScreen.set(v.screenId, arr);
  }

  const settingsRow = getOrCreateSettings();

  return {
    project: serializeProject(projectRow),
    messages: messageRows.map(serializeMessage),
    prdVersions: prdRows.map(serializePrdVersion),
    tasks: taskRows.map(serializeTask),
    designs: screenRows.map((screen) =>
      serializeDesignScreen(screen, versionsByScreen.get(screen.id) || [])
    ),
    flows: flowRows.map(serializeProjectFlow),
    designSpecs: designSpecRows.map(serializeDesignSpec),
    settings: serializeSettings(settingsRow),
  };
}
