import { Router, type IRouter } from "express";
import healthRouter from "./health";
import territorialRouter from "./territorial";
import generateRouteRouter from "./generateRoute";
import correctTourRouter from "./correctTour";

const router: IRouter = Router();

router.use(healthRouter);
router.use(territorialRouter);
router.use(generateRouteRouter);
router.use(correctTourRouter);

export default router;
