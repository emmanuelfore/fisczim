import { createRoot } from "react-dom/client";
import ProductAuth from "../auth/ProductAuth";
import ProductLanding from "./ProductLanding";

const product = document.documentElement.dataset.product;
if (product !== "payroll" && product !== "bus-ticketing") throw new Error("Unknown product landing page");
const isAuth = document.documentElement.dataset.page === "auth" || ["/auth", "/forgot-password", "/reset-password"].includes(window.location.pathname);
createRoot(document.getElementById("root")!).render(isAuth ? <ProductAuth product={product} /> : <ProductLanding product={product} />);
