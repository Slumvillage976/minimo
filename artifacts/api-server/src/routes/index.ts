import { Router, type IRouter } from "express";
import healthRouter from "./health";
import territorialRouter from "./territorial";
import generateRouteRouter from "./generateRoute";
import correctTourRouter from "./correctTour";
import savedToursRouter from "./savedTours";
import rebalanceToursRouter from "./rebalanceTours";
import relayPointsRouter from "./relayPoints";

const router: IRouter = Router();

router.use(healthRouter);
router.use(territorialRouter);
router.use(generateRouteRouter);
router.use(correctTourRouter);
router.use(savedToursRouter);
router.use(rebalanceToursRouter);
router.use(relayPointsRouter);

export default router;
