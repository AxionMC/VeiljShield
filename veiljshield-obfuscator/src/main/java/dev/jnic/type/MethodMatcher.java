package dev.jnic.type;

import dev.jnic.pipeline.TranslateException;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;
import org.simpleframework.xml.Attribute;
import org.simpleframework.xml.Root;
import org.simpleframework.xml.core.Commit;

@Root(name = "match")
public class MethodMatcher {
    @Attribute(name = "className", required = false)
    private String className;
    private Pattern classPattern;
    @Attribute(name = "methodName", required = false)
    private String methodName;
    private Pattern methodPattern;
    @Attribute(name = "methodDesc", required = false)
    private String methodDesc;
    private Pattern descPattern;

    /** Accept both the original attribute syntax and the supplied element syntax. */
    public static MethodMatcher fromElement(org.w3c.dom.Element element) throws TranslateException {
        MethodMatcher matcher = new MethodMatcher();
        matcher.className = value(element, "className");
        matcher.methodName = value(element, "methodName");
        matcher.methodDesc = value(element, "methodDesc");
        matcher.compile();
        return matcher;
    }

    private static String value(org.w3c.dom.Element parent, String name) {
        if (parent.hasAttribute(name)) return parent.getAttribute(name).trim();
        for (org.w3c.dom.Node child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
            if (child.getNodeType() == org.w3c.dom.Node.ELEMENT_NODE && name.equals(child.getNodeName())) {
                return child.getTextContent().trim();
            }
        }
        return null;
    }

    @Commit
    private void compile() throws TranslateException {
        try {
            this.classPattern = this.className == null || this.className.isEmpty() ? null : Pattern.compile(this.className);
            this.methodPattern = this.methodName == null || this.methodName.isEmpty() ? null : Pattern.compile(this.methodName);
            this.descPattern = this.methodDesc == null || this.methodDesc.isEmpty() ? null : Pattern.compile(this.methodDesc);
        } catch (PatternSyntaxException e) {
            throw new TranslateException(e.getMessage(), e);
        }
    }

    public boolean matches(String className, String methodName, String methodDesc) {
        if (this.classPattern != null && (className == null || !this.classPattern.matcher(className).matches())) {
            return false;
        }
        if (this.methodPattern != null && (methodName == null || !this.methodPattern.matcher(methodName).matches())) {
            return false;
        }
        if (this.descPattern != null && (methodDesc == null || !this.descPattern.matcher(methodDesc).matches())) {
            return false;
        }
        return true;
    }
}
