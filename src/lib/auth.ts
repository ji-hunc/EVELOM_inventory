import bcrypt from "bcryptjs";
import crypto from "crypto";
import { supabaseAdmin } from "./supabase-admin";
import { User } from "@/types";

export async function hashPassword(password: string): Promise<string> {
  const saltRounds = 12;
  return await bcrypt.hash(password, saltRounds);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

// 레거시 SHA256 비밀번호 검증 (마이그레이션용)
export async function verifyLegacyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  const salt = process.env.PASSWORD_SALT;
  if (!salt) return false;

  const hashedInput = crypto
    .createHash("sha256")
    .update(password + salt)
    .digest("hex");
  return hashedInput === hash;
}

export async function authenticateUser(
  username: string,
  password: string
): Promise<User | null> {
  try {
    const { data: user, error } = await supabaseAdmin
      .from("users")
      .select("*")
      .eq("username", username)
      .single();

    if (error || !user) {
      return null;
    }

    let isValidPassword = false;
    let needsMigration = false;

    // 먼저 bcryptjs로 검증 시도
    isValidPassword = await verifyPassword(password, user.password_hash);

    // bcryptjs 검증 실패 시 레거시 SHA256으로 시도
    if (!isValidPassword) {
      isValidPassword = await verifyLegacyPassword(password, user.password_hash);
      needsMigration = isValidPassword; // 레거시 비밀번호가 맞으면 마이그레이션 필요
    }

    if (!isValidPassword) {
      return null;
    }

    // 레거시 비밀번호인 경우 bcryptjs로 마이그레이션
    if (needsMigration) {
      console.log(`Migrating password for user: ${username}`);
      const newHash = await hashPassword(password);

      const { error: updateError } = await supabaseAdmin
        .from("users")
        .update({
          password_hash: newHash,
          updated_at: new Date().toISOString()
        })
        .eq("id", user.id);

      if (updateError) {
        console.error("Password migration failed:", updateError);
        // 마이그레이션 실패해도 로그인은 허용
      } else {
        console.log(`Password migration successful for user: ${username}`);
      }
    }

    // 비밀번호 해시는 클라이언트에 반환하지 않음
    const { password_hash, ...userWithoutPassword } = user;
    return userWithoutPassword;
  } catch (error) {
    console.error("Authentication error:", error);
    return null;
  }
}

export async function createUser(userData: {
  username: string;
  password: string;
  role: "master" | "general";
  assigned_location_id?: string;
  alert_threshold?: number;
}): Promise<User | null> {
  try {
    const hashedPassword = await hashPassword(userData.password);

    const { data: user, error } = await supabaseAdmin
      .from("users")
      .insert([
        {
          username: userData.username,
          password_hash: hashedPassword,
          role: userData.role,
          assigned_location_id: userData.assigned_location_id,
          alert_threshold: userData.alert_threshold || 30,
        },
      ])
      .select()
      .single();

    if (error) {
      console.error("User creation error:", error);
      return null;
    }

    const { password_hash, ...userWithoutPassword } = user;
    return userWithoutPassword;
  } catch (error) {
    console.error("User creation error:", error);
    return null;
  }
}
