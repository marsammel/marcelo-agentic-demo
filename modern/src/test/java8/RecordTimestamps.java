import java.io.BufferedReader;
import java.io.InputStreamReader;
import javax.xml.bind.DatatypeConverter;

/**
 * Records what Java 8 makes of each timestamp, for JsonBodyTest. Maven ignores this folder. Run it on JDK 8, from modern/src/test:
 * cut -f1 resources/timestamps-java8.tsv | docker run --rm -i -v "$PWD/java8:/w" -w /tmp eclipse-temurin:8-jdk sh -c "javac -d . /w/RecordTimestamps.java && java -Duser.timezone=UTC RecordTimestamps"
 */
public class RecordTimestamps {
    public static void main(String[] args) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        for (String text = in.readLine(); text != null; text = in.readLine()) {
            String result;
            try {
                result = String.valueOf(DatatypeConverter.parseDateTime(text).getTimeInMillis());
            } catch (IllegalArgumentException e) {
                result = "rejected";
            }
            System.out.print(text + "\t" + result + "\n");
        }
    }
}
