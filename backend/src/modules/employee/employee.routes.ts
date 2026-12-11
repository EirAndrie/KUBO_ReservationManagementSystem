import { Router } from "express";
import {
      createEmployeeController,
      getAllEmployeesController,
      getEmployeeByIdController,
      updateEmployeeController,
      deleteEmployeeController,
      resetEmployeePasswordController,
} from "./employee.controllers";
import {
      CreateEmployeeSchema,
      UpdateEmployeeSchame,
      ResetEmployeePasswordSchema,
} from "./repository/employee.schema";
import { validateBody, requireUuidParam } from "../../utils/http";
import { authorizeRoles } from "../auth/auth.middleware";

const router = Router();

// Employee management is Administrator-only (BR-008, BR-004 status changes).
router.use(authorizeRoles("administrator"));

router.post("/", validateBody(CreateEmployeeSchema), createEmployeeController);
router.get("/", getAllEmployeesController);
router.get(
      "/:employeeId",
      requireUuidParam("employeeId"),
      getEmployeeByIdController,
);
router.patch(
      "/:employeeId/password",
      requireUuidParam("employeeId"),
      validateBody(ResetEmployeePasswordSchema),
      resetEmployeePasswordController,
);
// FINALS: EMPLOYEE UPDATE + ARCHIVE route. PATCH /employees/:employeeId,
// Administrator only (router.use above). Same route for both: edit fields,
// or send { status: "Inactive" } to archive. Calls updateEmployee in
// employee.repository.ts -> update_employee_role_status.
router.patch(
      "/:employeeId",
      requireUuidParam("employeeId"),
      validateBody(UpdateEmployeeSchame),
      updateEmployeeController,
);
// FINALS: EMPLOYEE DELETE GUARD route. DELETE /employees/:employeeId.
// Calls deleteEmployee -> delete_unused_employee, which refuses if the
// employee has any history.
router.delete(
      "/:employeeId",
      requireUuidParam("employeeId"),
      deleteEmployeeController,
);

export default router;
