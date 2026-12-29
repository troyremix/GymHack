import { headers } from "next/headers"
import { accountFor } from "../lib/account"
import GymHack from "./GymHack"

export const dynamic = "force-dynamic"
export default async function Page() {
  const account = await accountFor(await headers(), import.meta.env.DEV)
  if (!account)
    return (
      <main className="gate">
        <img src="/summit.svg" alt="" width="70" height="56" />
        <h1>GymHack</h1>
        <p>请使用站点所有者的账号打开私人日志。</p>
        <a className="btn primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">
          登录后继续
        </a>
      </main>
    )
  return <GymHack account={account} />
}
