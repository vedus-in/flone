-- Hand-set order on the organization's Issues board.
--
-- Additive. Both columns start null, which is what "nobody has dragged this"
-- looks like, so every column keeps its priority order until somebody arranges
-- it. Rolling the app back past this migration is safe: older code never reads
-- or writes either column.

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "columnPosition" INTEGER,
ADD COLUMN     "columnType" "WorkflowStateType";
