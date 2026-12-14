import assert from "node:assert/strict";
import { test } from "node:test";
import { MESSAGE_INSCRIPTION_ENVOYEE, messageMotDePasse, resultatInscription } from "./erreurs-auth";

test("inscription : un compte existant n'est pas révélé", () => {
  assert.deepEqual(resultatInscription({ code: "user_already_exists", message: "User already registered" }), { ok: MESSAGE_INSCRIPTION_ENVOYEE });
  assert.deepEqual(resultatInscription({ message: "User already registered" }), { ok: MESSAGE_INSCRIPTION_ENVOYEE });
  assert.deepEqual(resultatInscription({ code: "email_exists", message: "Email address already exists" }), { ok: MESSAGE_INSCRIPTION_ENVOYEE });
});

test("inscription : messages en français, jamais le texte brut", () => {
  assert.deepEqual(resultatInscription({ code: "weak_password", message: "Password should be at least 12 characters" }),
    { erreur: "Mot de passe trop faible : 10 caractères minimum, évitez les mots de passe courants." });
  assert.deepEqual(resultatInscription({ status: 429, message: "email rate limit exceeded" }), { erreur: "Trop de tentatives : réessayez dans quelques minutes." });
  assert.deepEqual(resultatInscription({ code: "email_address_invalid", message: "Email address \"x@y\" is invalid" }), { erreur: "Email invalide" });
  assert.deepEqual(resultatInscription({ code: "signup_disabled", message: "Signups not allowed for this instance" }),
    { erreur: "Les inscriptions sont momentanément fermées : réessayez plus tard." });
  const inconnu = resultatInscription({ message: "Database error saving new user" });
  assert.ok("erreur" in inconnu && !/Database/.test(inconnu.erreur));
});

test("mot de passe", () => {
  assert.equal(messageMotDePasse({ code: "same_password", message: "New password should be different from the old password." }),
    "Choisissez un mot de passe différent de l'actuel.");
  assert.match(messageMotDePasse({ code: "weak_password" }), /trop faible/);
  assert.match(messageMotDePasse({ message: "Auth session missing!" }), /Session expirée/);
});
