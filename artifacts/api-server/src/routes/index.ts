import { Router, type IRouter } from "express";
import healthRouter from "./health";
import territorialRouter from "./territorial";
import generateRouteRouter from "./generateRoute";
import correctTourRouter from "./correctTour";
import savedToursRouter from "./savedTours";

const router: IRouter = Router();

router.use(healthRouter);
router.use(territorialRouter);
router.use(generateRouteRouter);
router.use(correctTourRouter);
router.use(savedToursRouter);

export default router;
