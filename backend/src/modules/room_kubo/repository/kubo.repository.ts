import type {
      CreateKuboDTO,
      UpdateKuboDTO,
      KuboResponseDTO,
} from "./kubo.schema";
import { db } from "../../../config/connectDB";
import { mapDatabaseError } from "../../../utils/http";
import logger from "../../../utils/logger";

export const createKubo = async (
      data: CreateKuboDTO,
      actorEmployeeId: string,
): Promise<KuboResponseDTO> => {
      try {
            const result = await db.query(
                  `
                  SELECT *
                  FROM kubo_management.fn_create_kubo(
                        p_number => $1,
                        p_type_id => $2,
                        p_status => $3::kubo.kubo_status,
                        p_actor_employee_id => $4
                  )
                  `,
                  [data.kuboNumber, data.kuboTypeId, data.status, actorEmployeeId],
            );
            return result.rows[0];
      } catch (error: any) {
            logger.error("Failed to insert kubo into database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(
                  error,
                  "Failed to insert kubo into database",
            );
      }
};

export const getKubos = async (params: {
      pagination: { limit: number; offset: number };
}): Promise<KuboResponseDTO[]> => {
      try {
            const result = await db.query(
                  `
                  SELECT *
                  FROM kubo_management.fn_get_kubos(
                        p_limit => $1,
                        p_offset => $2
                  )
                  `,
                  [params.pagination.limit, params.pagination.offset],
            );
            return result.rows;
      } catch (error: any) {
            logger.error("Failed to fetch kubos from database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(error, "Failed to fetch kubos from database");
      }
};

export const getKuboById = async (
      kuboId: string,
): Promise<KuboResponseDTO | null> => {
      try {
            const result = await db.query(
                  `
                  SELECT *
                  FROM kubo_management.fn_get_kubo_by_id($1)
                  `,
                  [kuboId],
            );
            return result.rows[0] ?? null;
      } catch (error: any) {
            logger.error("Failed to get kubo by id from database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(
                  error,
                  "Failed to get kubo by id from database",
            );
      }
};

/**
 * FINALS: KUBO UPDATE -> kubo_management.fn_update_kubo
 *
 * Changes a kubo's number and/or type. Fields left out stay the same.
 * The function checks: at least one field given, number is 1 to 20
 * characters, the kubo and the new type exist, and the number is not taken.
 * It locks the row, saves the change, and writes an "Update" audit log
 * (old and new values) in the same transaction.
 */
export const updateKubo = async (
      kuboId: string,
      data: UpdateKuboDTO,
      actorEmployeeId: string,
): Promise<KuboResponseDTO | null> => {
      try {
            const result = await db.query(
                  `
                  SELECT *
                  FROM kubo_management.fn_update_kubo(
                        p_kubo_id => $1,
                        p_kubo_number => $2,
                        p_kubo_type_id => $3,
                        p_actor_employee_id => $4
                  )
                  `,
                  [
                        kuboId,
                        data.kuboNumber ?? null,
                        data.kuboTypeId ?? null,
                        actorEmployeeId,
                  ],
            );
            return result.rows[0] ?? null;
      } catch (error: any) {
            logger.error("Failed to update kubo in database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(error, "Failed to update kubo in database");
      }
};

/**
 * FINALS: KUBO ARCHIVE (soft delete) -> kubo_management.fn_change_kubo_status
 *
 * Archiving a kubo = setting its status to OutOfService. The row is kept, so
 * reservation history stays intact; set it back to Available to restore it.
 * OutOfService is allowed from Available, Reserved, Occupied, or Cleaning,
 * not from Maintenance or UnderInspection.
 * The function only allows valid status transitions, locks the row, and
 * writes an "Update" audit log with the old and new status.
 */
export const changeKuboStatus = async (
      kuboId: string,
      status: string,
      actorEmployeeId: string,
): Promise<KuboResponseDTO | null> => {
      try {
            const result = await db.query(
                  `
                  SELECT *
                  FROM kubo_management.fn_change_kubo_status(
                        p_kubo_id => $1,
                        p_status => $2::kubo.kubo_status,
                        p_actor_employee_id => $3
                  )
                  `,
                  [kuboId, status, actorEmployeeId],
            );
            return result.rows[0] ?? null;
      } catch (error: any) {
            logger.error("Failed to change kubo status in database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(
                  error,
                  "Failed to change kubo status in database",
            );
      }
};

/**
 * Housekeeping action: returns a cleaned kubo to service (`Cleaning` →
 * `Available`) through `fn_mark_kubo_ready`.
 *
 * The function locks the kubo row, rejects any other current status with
 * `23514` (mapped to `400`), raises `P0002` (`404`) for an unknown kubo, and
 * writes the BR-067 audit row in the same transaction.
 */
export const markKuboReady = async (
      kuboId: string,
      actorEmployeeId: string,
): Promise<KuboResponseDTO | null> => {
      try {
            const result = await db.query(
                  `
                  SELECT *
                  FROM kubo_management.fn_mark_kubo_ready(
                        p_kubo_id => $1,
                        p_actor_employee_id => $2
                  )
                  `,
                  [kuboId, actorEmployeeId],
            );
            return result.rows[0] ?? null;
      } catch (error: any) {
            logger.error("Failed to mark kubo ready in database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(error, "Failed to mark kubo ready");
      }
};

/**
 * FINALS: KUBO DELETE GUARD -> kubo_management.fn_delete_unused_kubo
 *
 * Only deletes a kubo that was never reserved (for example, a typo entry).
 * If it has any reservation history, the database refuses and says to set
 * it to OutOfService instead, so used data is never removed.
 */
export const deleteKubo = async (
      kuboId: string,
      actorEmployeeId: string,
): Promise<boolean> => {
      try {
            const result = await db.query(
                  `
                  SELECT kubo_management.fn_delete_unused_kubo($1, $2) AS deleted
                  `,
                  [kuboId, actorEmployeeId],
            );
            return result.rows[0]?.deleted === true;
      } catch (error: any) {
            logger.error("Failed to delete kubo from database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(error, "Failed to delete kubo from database");
      }
};

export const searchKubos = async (params: {
      search?: string;
      kuboTypeId?: string;
      status?: string;
      pagination: { limit: number; offset: number };
}): Promise<KuboResponseDTO[]> => {
      const { search, kuboTypeId, status, pagination } = params;
      try {
            const result = await db.query(
                  `
                  SELECT *
                  FROM kubo_management.fn_get_kubos(
                        p_search => $1,
                        p_kubo_type_id => $2,
                        p_status => $3::kubo.kubo_status,
                        p_limit => $4,
                        p_offset => $5
                  )
                  `,
                  [
                        search ?? null,
                        kuboTypeId ?? null,
                        status ?? null,
                        pagination.limit,
                        pagination.offset,
                  ],
            );
            return result.rows;
      } catch (error: any) {
            logger.error("Failed to search kubos in database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(error, "Failed to search kubos in database");
      }
};

export const getAvailableKubos = async (params: {
      checkIn: string;
      checkOut: string;
      kuboTypeId?: string;
}): Promise<KuboResponseDTO[]> => {
      try {
            const result = await db.query(
                  `
                  SELECT *
                  FROM kubo_management.fn_search_available_kubos(
                        p_check_in => $1::date,
                        p_check_out => $2::date,
                        p_kubo_type_id => $3
                  )
                  `,
                  [params.checkIn, params.checkOut, params.kuboTypeId ?? null],
            );
            return result.rows;
      } catch (error: any) {
            logger.error("Failed to fetch available kubos from database", {
                  message: error.message,
                  stack: error.stack,
            });
            throw mapDatabaseError(
                  error,
                  "Failed to fetch available kubos from database",
            );
      }
};
