package tech.yanyin.verification.crypto.spec;

import tech.yanyin.verification.crypto.math.Curve;
import tech.yanyin.verification.crypto.math.GroupElement;
import tech.yanyin.verification.crypto.math.ed25519.Ed25519ScalarOps;

/**
 * EdDSA Curve specification that can also be referred to by name.
 * @author str4d
 *
 */
public class EdDSANamedCurveSpec extends EdDSAParameterSpec {
    private final String name;

    public EdDSANamedCurveSpec(String name, Curve curve,
                               String hashAlgo, Ed25519ScalarOps sc, GroupElement B) {
        super(curve, hashAlgo, sc, B);
        this.name = name;
    }

    public String getName() {
        return name;
    }
}
