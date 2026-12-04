const {
  getContactPermissionsCollection,
  getTeacherStudentAssignmentsCollection,
} = require("../config/db");

function buildContactPairKey(idA, idB) {
  const a = String(idA || "").trim();
  const b = String(idB || "").trim();
  if (!a || !b || a === b) return null;
  const [userAId, userBId] = [a, b].sort();
  return {
    userAId,
    userBId,
    pairKey: `${userAId}_${userBId}`,
  };
}

async function grantAssignmentMessaging(teacherId, studentId, actor = null) {
  const pair = buildContactPairKey(teacherId, studentId);
  if (!pair) return false;

  const permissionsCol = getContactPermissionsCollection();
  const now = new Date();

  await permissionsCol.updateOne(
    { pairKey: pair.pairKey },
    {
      $setOnInsert: {
        userAId: pair.userAId,
        userBId: pair.userBId,
        pairKey: pair.pairKey,
        source: "assignment",
        approvedBy: actor?.id ? String(actor.id) : null,
        approvedByEmail: actor?.email || "system-assignment",
        createdAt: now,
      },
      $set: { updatedAt: now },
    },
    { upsert: true }
  );

  return true;
}

async function revokeAssignmentMessagingIfUnused(teacherId, studentId) {
  const tId = String(teacherId || "").trim();
  const sId = String(studentId || "").trim();
  const pair = buildContactPairKey(tId, sId);
  if (!pair) return false;

  const assignmentsCol = getTeacherStudentAssignmentsCollection();
  const remainingCount = await assignmentsCol.countDocuments({
    status: { $ne: "deleted" },
    teacherId: tId,
    studentIds: sId,
  });

  if (remainingCount > 0) return false;

  const permissionsCol = getContactPermissionsCollection();
  await permissionsCol.deleteOne({
    pairKey: pair.pairKey,
    source: "assignment",
  });

  return true;
}

async function grantManyAssignmentMessaging(teacherId, studentIds = [], actor = null) {
  const uniqueIds = Array.from(
    new Set((studentIds || []).map((id) => String(id || "").trim()).filter(Boolean))
  );
  if (!teacherId || uniqueIds.length === 0) return;

  await Promise.all(
    uniqueIds.map((studentId) => grantAssignmentMessaging(teacherId, studentId, actor))
  );
}

async function revokeManyAssignmentMessagingIfUnused(teacherId, studentIds = []) {
  const uniqueIds = Array.from(
    new Set((studentIds || []).map((id) => String(id || "").trim()).filter(Boolean))
  );
  if (!teacherId || uniqueIds.length === 0) return;

  await Promise.all(
    uniqueIds.map((studentId) => revokeAssignmentMessagingIfUnused(teacherId, studentId))
  );
}

module.exports = {
  buildContactPairKey,
  grantAssignmentMessaging,
  revokeAssignmentMessagingIfUnused,
  grantManyAssignmentMessaging,
  revokeManyAssignmentMessagingIfUnused,
};
