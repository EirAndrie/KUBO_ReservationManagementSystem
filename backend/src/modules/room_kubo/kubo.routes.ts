import { Router } from "express";
import {
      createKuboController,
      getAllKubosController,
      getKuboByIdController,
      updateKuboController,
      changeKuboStatusController,
      markKuboReadyController,
      deleteKuboController,
      getKubosByTypeController,
      getAvailableKubosController,
} from "./kubo.controllers";
import {
      CreateKuboSchema,
      UpdateKuboSchema,
      ChangeKuboStatusSchema,
} from "./repository/kubo.schema";
import { validateBody, requireUuidParam } from "../../utils/http";
import { authorizeRoles } from "../auth/auth.middleware";

const router = Router();

// Mutations and deletion are Administrator-only (BR-018).
router.post(
      "/",
      authorizeRoles("administrator"),
      validateBody(CreateKuboSchema),
      createKuboController,
);
router.get("/", getAllKubosController);
router.get("/available", getAvailableKubosController);
router.get(
      "/type/:kuboTypeId",
      requireUuidParam("kuboTypeId"),
      getKubosByTypeController,
);
router.get("/:kuboId", requireUuidParam("kuboId"), getKuboByIdController);
// FINALS: KUBO ARCHIVE route. PATCH /kubos/:kuboId/status, Administrator only.
// Body { status: "OutOfService" } archives the kubo (soft delete), but not
// from Maintenance or UnderInspection (set it Available first). Calls
// changeKuboStatus in kubo.repository.ts -> fn_change_kubo_status.
router.patch(
      "/:kuboId/status",
      authorizeRoles("administrator"),
      requireUuidParam("kuboId"),
      validateBody(ChangeKuboStatusSchema),
      changeKuboStatusController,
);
// Housekeeping (BR-021, BR-063): Staff return a cleaned kubo to service. Only
// Cleaning -> Available; other status changes stay on the Administrator route.
router.patch(
      "/:kuboId/ready",
      authorizeRoles("staff"),
      requireUuidParam("kuboId"),
      markKuboReadyController,
);
// FINALS: KUBO UPDATE route. PATCH /kubos/:kuboId, Administrator only.
// Checks the UUID and the body, then calls updateKubo in kubo.repository.ts
// -> fn_update_kubo.
router.patch(
      "/:kuboId",
      authorizeRoles("administrator"),
      requireUuidParam("kuboId"),
      validateBody(UpdateKuboSchema),
      updateKuboController,
);
// FINALS: KUBO DELETE GUARD route. DELETE /kubos/:kuboId, Administrator only.
// Calls deleteKubo -> fn_delete_unused_kubo, which only removes a kubo that
// was never reserved. A used kubo must be archived instead.
router.delete(
      "/:kuboId",
      authorizeRoles("administrator"),
      requireUuidParam("kuboId"),
      deleteKuboController,
);

export default router;
