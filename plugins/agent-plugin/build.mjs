import { writePortable } from "./layout.mjs";
export default async function build(ctx) {
  writePortable(ctx);
}
