import { useState, type FormEvent } from "react";
import { Store } from "lucide-react";

type MerchantInput = {
  name: string;
  merchant_name: string;
  email: string;
  password: string;
};

function MerchantOnboarding({
  token,
  onNotice,
}: {
  token: string | null;
  onNotice: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [merchant, setMerchant] = useState<MerchantInput>({
    name: "",
    merchant_name: "",
    email: "",
    password: "",
  });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/merchants", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(merchant),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Unable to create merchant.");
      setMerchant({ name: "", merchant_name: "", email: "", password: "" });
      setOpen(false);
      onNotice("Merchant account created.");
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Unable to create merchant.",
      );
    }
  };
  const update = (key: keyof MerchantInput, value: string) =>
    setMerchant((current) => ({ ...current, [key]: value }));
  return (
    <section className="onboarding-wrap">
      <div className="onboarding-heading">
        <span>ACCOUNT ONBOARDING</span>
        <button
          className="button button-outline button-small"
          onClick={() => setOpen((value) => !value)}
        >
          <Store size={14} />
          {open ? "Close form" : "Add merchant"}
        </button>
      </div>
      {open && (
        <form className="content-panel create-merchant-form" onSubmit={submit}>
          <div className="panel-heading">
            <div>
              <h2>Onboard a merchant</h2>
              <p>Create a merchant portal account for a business.</p>
            </div>
          </div>
          <div className="merchant-form-grid">
            <label className="field-group">
              <span className="field-label">Contact name</span>
              <input
                className="text-input"
                value={merchant.name}
                onChange={(event) => update("name", event.target.value)}
                required
              />
            </label>
            <label className="field-group">
              <span className="field-label">Business name</span>
              <input
                className="text-input"
                value={merchant.merchant_name}
                onChange={(event) =>
                  update("merchant_name", event.target.value)
                }
                required
              />
            </label>
            <label className="field-group">
              <span className="field-label">Work email</span>
              <input
                className="text-input"
                type="email"
                value={merchant.email}
                onChange={(event) => update("email", event.target.value)}
                required
              />
            </label>
            <label className="field-group">
              <span className="field-label">Temporary password</span>
              <input
                className="text-input"
                type="password"
                value={merchant.password}
                onChange={(event) => update("password", event.target.value)}
                required
              />
            </label>
          </div>
          {error && <div className="form-error">{error}</div>}
          <button className="button button-primary">
            Create merchant account
          </button>
        </form>
      )}
    </section>
  );
}

export default MerchantOnboarding;
